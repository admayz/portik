//! Where the pictures of a recording come from. On the graphics card they never pass through the processor: the
//! desktop is copied there and encoded there. Where that is not possible (a turned screen, no driver) GDI copies them.
use windows::core::{Interface, Result};
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct3D::D3D_DRIVER_TYPE_UNKNOWN;
use windows::Win32::Graphics::Direct3D11::*;
use windows::Win32::Graphics::Dxgi::Common::*;
use windows::Win32::Graphics::Dxgi::*;
use windows::Win32::Graphics::Gdi::*;
use windows::Win32::Media::MediaFoundation::*;
use windows::Win32::UI::WindowsAndMessaging::*;

/// The pointer, and where its picture goes for a view that begins at `left, top`.
unsafe fn pointer(left: i32, top: i32) -> Option<(HICON, i32, i32)> {
    let mut pointer = CURSORINFO { cbSize: std::mem::size_of::<CURSORINFO>() as u32, ..Default::default() };
    if GetCursorInfo(&mut pointer).is_err() || pointer.flags != CURSOR_SHOWING {
        return None;
    }
    let mut icon = ICONINFO::default();
    GetIconInfo(pointer.hCursor.into(), &mut icon).ok()?;
    let _ = DeleteObject(icon.hbmMask.into());
    let _ = DeleteObject(icon.hbmColor.into());
    Some((pointer.hCursor.into(), pointer.ptScreenPos.x - left - icon.xHotspot as i32, pointer.ptScreenPos.y - top - icon.yHotspot as i32))
}

pub enum Screen {
    Card(Box<Card>),
    Gdi(Gdi),
}

impl Screen {
    /// The next picture. None when there is none to give right now.
    pub unsafe fn frame(&mut self) -> Result<Option<IMFSample>> {
        match self {
            Screen::Card(c) => c.frame(),
            Screen::Gdi(g) => g.frame().map(Some),
        }
    }
}

pub struct Gdi {
    screen: HDC,
    memory: HDC,
    bitmap: HBITMAP,
    old: HGDIOBJ,
    bits: *const u8,
    area: (i32, i32, i32, i32),
}

impl Gdi {
    pub unsafe fn new(left: i32, top: i32, w: i32, h: i32) -> Result<Self> {
        let screen = GetDC(None);
        let header = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER { biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32, biWidth: w, biHeight: -h, biPlanes: 1, biBitCount: 32, ..Default::default() },
            ..Default::default()
        };
        let mut bits = std::ptr::null_mut();
        let bitmap = match CreateDIBSection(Some(screen), &header, DIB_RGB_COLORS, &mut bits, None, 0) {
            Ok(b) => b,
            Err(e) => {
                ReleaseDC(None, screen);
                return Err(e);
            }
        };
        let memory = CreateCompatibleDC(Some(screen));
        let old = SelectObject(memory, bitmap.into());
        Ok(Self { screen, memory, bitmap, old, bits: bits as *const u8, area: (left, top, w, h) })
    }

    unsafe fn frame(&mut self) -> Result<IMFSample> {
        let (left, top, w, h) = self.area;
        // A locked screen or a UAC prompt cannot be copied; the last picture stays for that moment.
        if BitBlt(self.memory, 0, 0, w, h, Some(self.screen), left, top, SRCCOPY | CAPTUREBLT).is_ok() {
            if let Some((icon, x, y)) = pointer(left, top) {
                let _ = DrawIconEx(self.memory, x, y, icon, 0, 0, 0, None, DI_NORMAL);
            }
        }
        super::sample(std::slice::from_raw_parts(self.bits, (w * h * 4) as usize))
    }
}

impl Drop for Gdi {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.memory, self.old);
            let _ = DeleteObject(self.bitmap.into());
            let _ = DeleteDC(self.memory);
            ReleaseDC(None, self.screen);
        }
    }
}

/// Room for the largest pointer Windows offers.
const POINTER: i32 = 256;

pub struct Card {
    pub manager: IMFDXGIDeviceManager,
    device: ID3D11Device,
    context: ID3D11DeviceContext,
    output: IDXGIOutput1,
    duplication: Option<IDXGIOutputDuplication>,
    /// The chosen part as last seen, without the pointer.
    desktop: ID3D11Texture2D,
    /// A small piece that GDI can draw the pointer on.
    canvas: ID3D11Texture2D,
    canvas_size: (i32, i32),
    samples: Option<IMFVideoSampleAllocatorEx>,
    /// On the desktop, and on this output.
    left: i32,
    top: i32,
    x: i32,
    y: i32,
    w: i32,
    h: i32,
    wait: u32,
}

unsafe fn output_at(left: i32, top: i32) -> Result<(IDXGIAdapter1, IDXGIOutput1, RECT)> {
    let factory: IDXGIFactory1 = CreateDXGIFactory1()?;
    for a in 0.. {
        let adapter = factory.EnumAdapters1(a)?; // fails after the last one
        for o in 0.. {
            let Ok(output) = adapter.EnumOutputs(o) else { break };
            let desc = output.GetDesc()?;
            let r = desc.DesktopCoordinates;
            if desc.AttachedToDesktop.as_bool() && left >= r.left && left < r.right && top >= r.top && top < r.bottom {
                // A turned screen is handed over lying down.
                if desc.Rotation != DXGI_MODE_ROTATION_IDENTITY && desc.Rotation != DXGI_MODE_ROTATION_UNSPECIFIED {
                    return Err(E_NOTIMPL.into());
                }
                return Ok((adapter, output.cast()?, r));
            }
        }
    }
    Err(E_FAIL.into())
}

fn area(x: i32, y: i32, w: i32, h: i32) -> D3D11_BOX {
    D3D11_BOX { left: x as u32, top: y as u32, front: 0, right: (x + w) as u32, bottom: (y + h) as u32, back: 1 }
}

impl Card {
    pub unsafe fn new(left: i32, top: i32, w: i32, h: i32) -> Result<Self> {
        let (adapter, output, screen) = output_at(left, top)?;
        let (mut device, mut context) = (None, None);
        let flags = D3D11_CREATE_DEVICE_BGRA_SUPPORT | D3D11_CREATE_DEVICE_VIDEO_SUPPORT;
        D3D11CreateDevice(&adapter, D3D_DRIVER_TYPE_UNKNOWN, HMODULE::default(), flags, None, D3D11_SDK_VERSION, Some(&mut device), None, Some(&mut context))?;
        let (device, context): (ID3D11Device, ID3D11DeviceContext) = (device.ok_or(E_FAIL)?, context.ok_or(E_FAIL)?);
        // The encoder uses the same device from its own threads.
        let _ = device.cast::<ID3D11Multithread>()?.SetMultithreadProtected(true);
        let (mut token, mut manager) = (0, None);
        MFCreateDXGIDeviceManager(&mut token, &mut manager)?;
        let manager = manager.ok_or(E_FAIL)?;
        manager.ResetDevice(&device, token)?;

        let texture = |w: i32, h: i32, bind: D3D11_BIND_FLAG, misc: u32| -> Result<ID3D11Texture2D> {
            let desc = D3D11_TEXTURE2D_DESC {
                Width: w as u32,
                Height: h as u32,
                MipLevels: 1,
                ArraySize: 1,
                Format: DXGI_FORMAT_B8G8R8A8_UNORM,
                SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 },
                Usage: D3D11_USAGE_DEFAULT,
                BindFlags: bind.0 as u32,
                CPUAccessFlags: 0,
                MiscFlags: misc,
            };
            let mut made = None;
            device.CreateTexture2D(&desc, None, Some(&mut made))?;
            made.ok_or_else(|| E_FAIL.into())
        };
        let canvas_size = (w.min(POINTER), h.min(POINTER));
        let desktop = texture(w, h, D3D11_BIND_SHADER_RESOURCE, 0)?;
        let canvas = texture(canvas_size.0, canvas_size.1, D3D11_BIND_RENDER_TARGET, D3D11_RESOURCE_MISC_GDI_COMPATIBLE.0 as u32)?;
        let duplication = Some(output.DuplicateOutput(&device)?);
        let (x, y) = (left - screen.left, top - screen.top);
        let mut card = Self { manager, device, context, output, duplication, desktop, canvas, canvas_size, samples: None, left, top, x, y, w, h, wait: 0 };
        for _ in 0..5 {
            if card.look(100, true) {
                return Ok(card);
            }
        }
        Err(DXGI_ERROR_WAIT_TIMEOUT.into())
    }

    /// Textures the encoder hands back when it is done with them.
    pub unsafe fn prepare(&mut self, input: &IMFMediaType) -> Result<()> {
        let mut made: Option<IMFVideoSampleAllocatorEx> = None;
        MFCreateVideoSampleAllocatorEx(&IMFVideoSampleAllocatorEx::IID, &mut made as *mut _ as *mut _)?;
        let samples = made.ok_or(E_FAIL)?;
        let mut how = None;
        MFCreateAttributes(&mut how, 2)?;
        let how = how.ok_or(E_FAIL)?;
        how.SetUINT32(&MF_SA_D3D11_USAGE, D3D11_USAGE_DEFAULT.0 as u32)?;
        how.SetUINT32(&MF_SA_D3D11_BINDFLAGS, (D3D11_BIND_RENDER_TARGET.0 | D3D11_BIND_SHADER_RESOURCE.0) as u32)?;
        samples.SetDirectXManager(&self.manager)?;
        samples.InitializeSampleAllocatorEx(3, 10, &how, input)?;
        self.samples = Some(samples);
        Ok(())
    }

    /// Takes over what changed on the desktop; whether there was anything.
    unsafe fn look(&mut self, timeout: u32, first: bool) -> bool {
        let Some(duplication) = &self.duplication else {
            // Lost to a UAC prompt, a lock or a change of resolution. The last picture stays until it is back.
            self.wait = self.wait.saturating_sub(1);
            if self.wait == 0 {
                self.wait = 10;
                self.duplication = self.output.DuplicateOutput(&self.device).ok();
            }
            return false;
        };
        let (mut info, mut found) = (DXGI_OUTDUPL_FRAME_INFO::default(), None);
        match duplication.AcquireNextFrame(timeout, &mut info, &mut found) {
            Ok(()) => {
                let mut taken = false;
                // Without a present only the pointer moved, and that is drawn here anyway.
                if first || info.LastPresentTime != 0 {
                    if let Some(from) = found.and_then(|f: IDXGIResource| f.cast::<ID3D11Texture2D>().ok()) {
                        let mut desc = D3D11_TEXTURE2D_DESC::default();
                        from.GetDesc(&mut desc);
                        if self.x + self.w <= desc.Width as i32 && self.y + self.h <= desc.Height as i32 && desc.Format == DXGI_FORMAT_B8G8R8A8_UNORM {
                            self.context.CopySubresourceRegion(&self.desktop, 0, 0, 0, 0, &from, 0, Some(&area(self.x, self.y, self.w, self.h)));
                            taken = true;
                        }
                    }
                }
                let _ = duplication.ReleaseFrame();
                taken
            }
            Err(e) if e.code() == DXGI_ERROR_WAIT_TIMEOUT => false,
            Err(_) => {
                (self.duplication, self.wait) = (None, 0);
                false
            }
        }
    }

    unsafe fn frame(&mut self) -> Result<Option<IMFSample>> {
        self.look(0, false);
        let Some(samples) = &self.samples else { return Err(E_UNEXPECTED.into()) };
        let sample = match samples.AllocateSample() {
            Ok(s) => s,
            Err(e) if e.code() == MF_E_SAMPLEALLOCATOR_EMPTY => return Ok(None), // the encoder is behind: skip one
            Err(e) => return Err(e),
        };
        let buffer = sample.GetBufferByIndex(0)?;
        let mut to: Option<ID3D11Texture2D> = None;
        let dxgi: IMFDXGIBuffer = buffer.cast()?;
        dxgi.GetResource(&ID3D11Texture2D::IID, &mut to as *mut _ as *mut _)?;
        let (to, at) = (to.ok_or(E_FAIL)?, dxgi.GetSubresourceIndex()?);
        self.context.CopySubresourceRegion(&to, at, 0, 0, 0, &self.desktop, 0, None);
        self.draw_pointer(&to, at)?;
        buffer.SetCurrentLength(buffer.cast::<IMF2DBuffer>()?.GetContiguousLength()?)?;
        Ok(Some(sample))
    }

    unsafe fn draw_pointer(&self, to: &ID3D11Texture2D, at: u32) -> Result<()> {
        let Some((icon, x, y)) = pointer(self.left, self.top) else { return Ok(()) };
        if x >= self.w || y >= self.h || x <= -POINTER || y <= -POINTER {
            return Ok(());
        }
        let (cw, ch) = self.canvas_size;
        let (cx, cy) = (x.clamp(0, self.w - cw), y.clamp(0, self.h - ch));
        self.context.CopySubresourceRegion(&self.canvas, 0, 0, 0, 0, &self.desktop, 0, Some(&area(cx, cy, cw, ch)));
        let surface: IDXGISurface1 = self.canvas.cast()?;
        let dc = surface.GetDC(false)?;
        let _ = DrawIconEx(dc, x - cx, y - cy, icon, 0, 0, 0, None, DI_NORMAL);
        surface.ReleaseDC(None)?;
        self.context.CopySubresourceRegion(to, at, cx as u32, cy as u32, 0, &self.canvas, 0, None);
        Ok(())
    }
}
