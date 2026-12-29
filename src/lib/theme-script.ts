/**
 * Runs before first paint, so that the wrong theme never flashes. A public page follows `?theme`, else
 * the visitor's system; the app follows its setting. The content policy of a public page allows it by
 * hash (src/proxy.ts), so it is a constant.
 */
export const THEME_SCRIPT = `(function(){try{var light;var prefersLight=function(){return window.matchMedia("(prefers-color-scheme:light)").matches};if(location.pathname.indexOf("/s/")===0){var q=new URLSearchParams(location.search).get("theme");light=q==="light"||(q!=="dark"&&prefersLight())}else{var s=JSON.parse(localStorage.getItem("rig:settings")||"{}").state;if(!s)return;light=s.theme==="light"||(s.theme==="system"&&prefersLight())}if(light){document.documentElement.classList.remove("dark");var m=document.querySelector('meta[name=theme-color]');if(!m){m=document.createElement("meta");m.name="theme-color";document.head.appendChild(m)}m.setAttribute("content","#ffffff")}}catch(e){}})()`;
