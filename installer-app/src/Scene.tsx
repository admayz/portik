/**
 * The website's picture (site/scene.ts), drawn for a tall panel: the arches of the logo over the sea. Its colours are
 * in App.css. The boat crosses the arch as the work goes on, and once Portik is installed its notch and dock appear.
 */
export default function Scene({ progress, installed }: { progress: number; installed: boolean }) {
  return (
    <svg className="scene" viewBox="0 0 300 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="sky" x2="0" y2="1"><stop stopColor="var(--sky1)" /><stop offset="1" stopColor="var(--sky2)" /></linearGradient>
        <linearGradient id="sea" x2="0" y2="1"><stop stopColor="var(--sea1)" /><stop offset="1" stopColor="var(--sea2)" /></linearGradient>
        <linearGradient id="floor" x2="0" y2="1"><stop stopColor="var(--floor1)" /><stop offset="1" stopColor="var(--floor2)" /></linearGradient>
        <linearGradient id="wall"><stop stopColor="var(--wallb)" /><stop offset="1" stopColor="var(--walla)" /></linearGradient>
      </defs>
      <rect width="300" height="320" fill="url(#sky)" />
      <g className="stars" fill="#fff">
        <circle cx="104" cy="196" r="1" /><circle cx="126" cy="158" r="1.3" /><circle cx="150" cy="184" r=".8" />
        <circle cx="168" cy="146" r="1" /><circle cx="92" cy="232" r="1.2" /><circle cx="140" cy="222" r=".8" />
        <circle cx="212" cy="176" r="1.2" /><circle cx="176" cy="244" r="1" /><circle cx="118" cy="252" r=".7" />
      </g>
      <circle cx="190" cy="212" r="21" fill="var(--sun)" />
      <path d="M50 316q34-24 72-17t58 9 42 8z" fill="var(--hill1)" />
      <path d="M150 316q30-18 60-14t60-14v28z" fill="var(--hill2)" />
      <rect y="314" width="300" height="110" fill="url(#sea)" />
      <path d="M177 315h26l16 97h-58z" fill="var(--sun)" opacity=".26" />
      <g stroke="var(--glint)" strokeWidth="1.6" strokeLinecap="round">
        <path d="M84 330h22M168 334h34M120 346h18M88 366h36M186 360h26M142 380h40M82 396h28M176 400h30" />
      </g>
      <g className="boat" style={{ transform: `translateX(${progress * 96}px)` }}>
        <path className="sway" d="M80 356h38l-6 9H85zM98 353v-36l20 32z" fill="var(--sail)" />
      </g>
      <path d="M0 412h300v88H0z" fill="url(#floor)" />
      <path d="M0 432h300M0 462h300M112 412 74 500M150 412v88M188 412l38 88" stroke="var(--joint)" strokeWidth="1.4" />
      <path fill="var(--in3)" fillRule="evenodd" d="M0 0h300v500H0zM72 500V205a78 78 0 0 1 156 0v295z" />
      <path fill="var(--w3)" fillRule="evenodd" d="M0 0h300v500H0zM65 500V206a85 85 0 0 1 170 0v294z" />
      <path fill="var(--in2)" fillRule="evenodd" d="M0 0h300v500H0zM45 500V209a105 105 0 0 1 210 0v291z" />
      <path fill="var(--w2)" fillRule="evenodd" d="M0 0h300v500H0zM37 500V211a113 113 0 0 1 226 0v289z" />
      <path fill="var(--in1)" fillRule="evenodd" d="M0 0h300v500H0zM17 500V215a133 133 0 0 1 266 0v285z" />
      <path fill="url(#wall)" fillRule="evenodd" d="M0 0h300v500H0zM8 500V217a142 142 0 0 1 284 0v283z" />
      <g className={installed ? "portik shown" : "portik"}>
        <g className="notch">
          <path d="M82 0h136q-7 0-7 7v17q0 12-12 12H101q-12 0-12-12V7q0-7-7-7z" fill="#12161b" />
          <circle cx="107" cy="18" r="5" fill="#5b8cff" />
          <path d="M120 18h26" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <path d="M184 14v8M190 11v14M196 15v6" stroke="#8fb0ff" strokeWidth="2.4" strokeLinecap="round" />
        </g>
        <g className="dock">
          <rect x="34" y="456" width="232" height="28" rx="10" fill="#12161b" />
          <path d="M46 470h18" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <rect x="104" y="463" width="14" height="14" rx="4" fill="#5b8cff" />
          <rect x="123" y="463" width="14" height="14" rx="4" fill="#f2b84b" />
          <rect x="142" y="463" width="14" height="14" rx="4" fill="#4b9fb3" />
          <rect x="161" y="463" width="14" height="14" rx="4" fill="#e8604c" />
          <rect x="180" y="463" width="14" height="14" rx="4" fill="#3da56b" />
          <path d="M238 470h16" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}
