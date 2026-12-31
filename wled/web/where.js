// Finds this phone's place (the browser asks first) and hands it to the light's page, which http pages can't do
// for themselves. where.html#http://<light>/btl : it only ever goes back to an address on a home network.
"use strict";
const $ = id => document.getElementById(id);
function lightPage(hash) {
  let u; try { u = new URL(decodeURIComponent(hash.replace(/^#/, ""))); } catch (e) { return null; }
  const h = u.hostname, home = /^(10|127)\.\d+\.\d+\.\d+$|^192\.168\.\d+\.\d+$|^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$|^4\.3\.2\.1$/.test(h) || /^[a-z0-9-]+\.local$/.test(h);
  return u.protocol === "http:" && home && u.pathname === "/btl" ? u.origin + "/btl" : null;
}
$("go").onclick = () => {
  if (!navigator.geolocation) { $("n").textContent = "This browser can't tell. Look up your town's latitude and longitude instead."; return; }
  $("n").textContent = "Looking…";
  navigator.geolocation.getCurrentPosition(p => {
    const at = p.coords.latitude.toFixed(2) + ", " + p.coords.longitude.toFixed(2), page = lightPage(location.hash);
    $("n").textContent = at; $("copy").hidden = false;
    $("copy").onclick = () => navigator.clipboard.writeText(at).then(() => { $("copy").textContent = "Copied"; }, () => {});
    if (page) { $("back").href = page + "#sun=" + at.replace(" ", ""); $("back").hidden = false; }
  }, e => { $("n").textContent = e.code === 1 ? "Location is blocked for this page. Allow it, or look up your town's latitude and longitude." : "Couldn't find it. Try again, or look up your town's latitude and longitude."; },
  { maximumAge: 3600000, timeout: 20000 });
};
