# Ekran görüntüsü paylaşımını kendi alan adında kurar (Cloudflare Worker + R2).
# Önce: Cloudflare panelinde R2'yi bir kez etkinleştir. Sonra bu betiği çalıştır.
# Anahtar burada üretilir, Cloudflare'e ve yalnız bu bilgisayardaki Portik'e yazılır.
param([string]$Domain)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
if (-not $Domain) { $Domain = Read-Host "Paylaşım adresi (ör. ss.alanadin.com)" }
$Domain = $Domain.Trim().ToLower() -replace '^https?://', '' -replace '/.*$', ''
if ($Domain -notmatch '^[a-z0-9-]+(\.[a-z0-9-]+)+$') { throw "Geçersiz alan adı: $Domain" }
if (-not (Get-Command bunx -ErrorAction SilentlyContinue)) { $env:PATH = "$env:USERPROFILE\.bun\bin;$env:PATH" }
function Invoke-Wrangler { bunx wrangler@4.158.0 @args; if ($LASTEXITCODE -ne 0) { throw "Komut başarısız: wrangler $args" } }

# Adlar yayındaki Worker ve depo ile aynı kalmalı: değişirse yeni, boş bir depo açılır ve eski bağlantılar çalışmaz.
[IO.File]::WriteAllText("$PSScriptRoot\wrangler.toml", @"
name = "nectar-share"
main = "worker.js"
compatibility_date = "2026-01-01"
workers_dev = false
preview_urls = false
routes = [{ pattern = "$Domain", custom_domain = true }]

[[r2_buckets]]
binding = "BUCKET"
bucket_name = "nectar-share"

[ai]
binding = "AI"
"@)

"1/4  Cloudflare girişi (tarayıcı açılacak)"
Invoke-Wrangler login
"2/4  Depo ve temizlik kuralları"
# Depo zaten varsa bu adımlar hata verir; sorun değil.
bunx wrangler@4.158.0 r2 bucket create nectar-share --update-config=false
bunx wrangler@4.158.0 r2 bucket lifecycle add nectar-share one-day 1/ --expire-days 1 --force
bunx wrangler@4.158.0 r2 bucket lifecycle add nectar-share one-week 7/ --expire-days 7 --force
"3/4  Worker yayınlanıyor"
Invoke-Wrangler deploy
"4/4  Gizli anahtar"
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
$key = [Convert]::ToBase64String($bytes) -replace '[+/=]', ''
$key | bunx wrangler@4.158.0 secret put KEY
if ($LASTEXITCODE -ne 0) { throw "Anahtar yazılamadı" }
$dir = "$env:APPDATA\com.admayz.portik"
New-Item -ItemType Directory -Force $dir | Out-Null
[IO.File]::WriteAllText("$dir\share.json", (@{ url = "https://$Domain"; key = $key } | ConvertTo-Json))
""
"Hazır: https://$Domain"
"Ekran görüntüsünde alanı seçip 'Bağlantı al' düğmesine basabilirsin."
