const fs = require("fs");
const s = fs.readFileSync("C:/Users/quint/OneDrive/Desktop/TraceGrid/tracegrid_app/.publish-build/.open-next/assets/_next/static/chunks/0puwtkatc2yl3.js", "utf8");
let idx = 0;
let n = 0;
while (n < 15) {
  const i = s.indexOf("useState", idx);
  if (i < 0) break;
  console.log(s.slice(i, i + 60).replace(/\n/g, " "));
  idx = i + 8;
  n++;
}
console.log("count", n);
