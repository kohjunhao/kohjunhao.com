import { singaporeMinute } from "@/lib/clock";

/** On the page's root element while the 3D picture is showing. Without it the page is a plain document. */
export const LIVE = "live";
export const NIGHT = "night";

const DAWN_MINUTE = 6.2 * 60;
const DUSK_MINUTE = 19.5 * 60;

export const isNight = (minute: number) => minute < DAWN_MINUTE || minute > DUSK_MINUTE;

/** A window this small has no room for the picture's menu and sheets: a desktop zoomed far in, or a very small screen. */
export const CRAMPED = "(max-width: 526px) and (max-height: 500px)";

/** Whether this browser can draw the picture. */
export function canDraw() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

/** Runs before first paint, so the layout never jumps and a night visit never flashes cream. */
export const FRONT_SCRIPT = `(function(){
var root=document.documentElement,minute=(${singaporeMinute})(new Date());
if(minute<${DAWN_MINUTE}||minute>${DUSK_MINUTE})root.classList.add("${NIGHT}");
if(!matchMedia("${CRAMPED}").matches&&(${canDraw})())root.classList.add("${LIVE}");
})()`;
