/**
 * The picture behind Portik: the arches of its logo as an arcade by the sea, one behind another, light from the right.
 * Its colours are in style.css (.scene), once for the day and once for the night. `id` keeps the gradients of two
 * pictures on one page apart.
 */
export const scene = (id: string) => `<svg class="scene" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>
<linearGradient id="${id}s" x2="0" y2="1"><stop stop-color="var(--sky1)"/><stop offset=".62" stop-color="var(--sky2)"/></linearGradient>
<linearGradient id="${id}w" x2="0" y2="1"><stop stop-color="var(--sea1)"/><stop offset="1" stop-color="var(--sea2)"/></linearGradient>
<linearGradient id="${id}f" x2="0" y2="1"><stop stop-color="var(--floor1)"/><stop offset="1" stop-color="var(--floor2)"/></linearGradient>
<linearGradient id="${id}a"><stop stop-color="var(--wallb)"/><stop offset=".5" stop-color="var(--walla)"/><stop offset="1" stop-color="var(--walla)"/></linearGradient></defs>
<rect x="-400" y="-400" width="2400" height="1400" fill="url(#${id}s)"/><g class="stars" fill="#fff"><circle cx="300" cy="30" r="1.0"/><circle cx="497" cy="113" r="1.6"/><circle cx="694" cy="196" r="2.2"/><circle cx="891" cy="279" r="1.0"/><circle cx="1088" cy="362" r="1.6"/><circle cx="1285" cy="85" r="2.2"/><circle cx="482" cy="168" r="1.0"/><circle cx="679" cy="251" r="1.6"/><circle cx="876" cy="334" r="2.2"/><circle cx="1073" cy="57" r="1.0"/><circle cx="1270" cy="140" r="1.6"/><circle cx="467" cy="223" r="2.2"/><circle cx="664" cy="306" r="1.0"/><circle cx="861" cy="389" r="1.6"/><circle cx="1058" cy="112" r="2.2"/><circle cx="1255" cy="195" r="1.0"/><circle cx="452" cy="278" r="1.6"/><circle cx="649" cy="361" r="2.2"/><circle cx="846" cy="84" r="1.0"/><circle cx="1043" cy="167" r="1.6"/><circle cx="1240" cy="250" r="2.2"/><circle cx="437" cy="333" r="1.0"/><circle cx="634" cy="56" r="1.6"/><circle cx="831" cy="139" r="2.2"/><circle cx="1028" cy="222" r="1.0"/><circle cx="1225" cy="305" r="1.6"/><circle cx="422" cy="388" r="2.2"/><circle cx="619" cy="111" r="1.0"/><circle cx="816" cy="194" r="1.6"/><circle cx="1013" cy="277" r="2.2"/><circle cx="1210" cy="360" r="1.0"/><circle cx="407" cy="83" r="1.6"/><circle cx="604" cy="166" r="2.2"/><circle cx="801" cy="249" r="1.0"/></g>
<circle cx="1140" cy="380" r="58" fill="var(--sun)"/>
<path d="M200 640q150-70 300-52t210 34 190 18H200z" fill="var(--hill1)"/><path d="M880 640q110-46 220-40t240-40v80z" fill="var(--hill2)"/>
<rect x="-400" y="638" width="2400" height="500" fill="url(#${id}w)"/>
<path class="shine" d="M1100 640h80l40 190h-160z" fill="var(--sun)" opacity=".28"/><g class="shine" stroke="var(--glint)" stroke-width="3" stroke-linecap="round"><path d="M400 664h60"/><path d="M1010 672h90"/><path d="M530 690h70"/><path d="M1240 690h40"/><path d="M470 722h130"/><path d="M960 712h70"/><path d="M1040 756h110"/><path d="M600 764h90"/><path d="M400 782h120"/><path d="M850 794h140"/><path d="M620 806h70"/></g>
<path d="M410 716l84 0-12 18h-60zM452 710v-74l42 66z" fill="var(--sail)"/>
<path d="M-400 830H2000v400H-400z" fill="url(#${id}f)"/>
<g stroke="var(--joint)" stroke-width="2"><path d="M-400 868H2000M-400 924H2000M640 830 520 1000M800 830v170M960 830l120 170M480 830 240 1000M1120 830l240 170"/></g>
<path fill="var(--in3)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M330 1400V590.0a470.0 470.0 0 0 1 940 0V1400z"/><path fill="var(--w3)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M300 1400V596.0a500.0 500.0 0 0 1 1000 0V1400z"/>
<path fill="var(--in2)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M218 1400V612.0a582.0 582.0 0 0 1 1164 0V1400z"/><path fill="var(--w2)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M180 1400V622.0a620.0 620.0 0 0 1 1240 0V1400z"/>
<path fill="var(--in1)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M84 1400V646.0a716.0 716.0 0 0 1 1432 0V1400z"/><path fill="url(#${id}a)" fill-rule="evenodd" d="M-400-400H2000V1400H-400z M36 1400V660.0a764.0 764.0 0 0 1 1528 0V1400z"/>
</svg>`;
