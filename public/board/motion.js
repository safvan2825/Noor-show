(() => {
  const cv = document.querySelector("#waves"),
    c = cv.getContext("2d"),
    P = Math.PI * 2;
  const enabled = matchMedia(
    "(orientation: landscape) and (prefers-reduced-motion: no-preference)",
  );
  function draw(t) {
    c.clearRect(0, 0, 1920, 1080);
    function wave(x, y, w, h, angle, color, phase) {
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      c.strokeStyle = color;
      c.lineWidth = 1.6;
      for (let i = 0; i < 16; i++) {
        c.globalAlpha = 0.23 * Math.sin((Math.PI * (i + 1)) / 17);
        c.beginPath();
        for (let j = 0; j <= 120; j++) {
          let u = j / 120;
          let a = h * Math.sin(Math.PI * u) ** 2;
          let v =
            a *
            (Math.sin(u * 7 - t + phase + i * 0.105) * 0.64 + (i - 8) * 0.057);
          c.lineTo(u * w, v);
        }
        c.stroke();
      }
      c.restore();
    }
    wave(451, 85, 810, 78, 0, "#8041c9", 0);
    wave(451, 85, 810, 73, 0, "#74bf18", 3.2);
    wave(28, 100, 840, 48, Math.PI / 2, "#8239be", 1);
    wave(1890, 60, 930, 48, Math.PI / 2, "#66ba1f", 4);
    wave(235, 1045, 590, 36, 0, "#7ec01a", 2);
    wave(1090, 1045, 435, 37, 0, "#7d39ac", 4);
    function star(x, y, r, i) {
      c.save();
      c.translate(x + 14 * Math.sin(t + i), y + 10 * Math.cos(t + i));
      let k = (1 + Math.sin(2 * t + i * 3)) / 2;
      c.scale(r * (0.45 + 0.55 * k), r * (0.45 + 0.55 * k));
      c.fillStyle = ["#682597", "#78b727", "#ee9022"][i % 3];
      c.globalAlpha = 0.38 + 0.45 * k;
      c.beginPath();
      c.moveTo(0, -1);
      for (let j = 0; j < 4; j++) {
        c.quadraticCurveTo(0.09, -0.09, 1, 0);
        c.rotate(Math.PI / 2);
      }
      c.fill();
      c.restore();
    }
    [
      [556, 50, 13],
      [670, 111, 19],
      [770, 37, 10],
      [889, 83, 25],
      [999, 50, 13],
      [1100, 117, 11],
      [1192, 62, 16],
      [33, 335, 11],
      [1885, 633, 13],
      [402, 1045, 11],
      [1310, 1040, 10],
    ].forEach((a, i) => star(...a, i));
  }
  let timer;
  function update() {
    clearInterval(timer);
    cv.hidden = !enabled.matches;
    if (enabled.matches && !document.hidden)
      timer = setInterval(() => {
        if (!document.querySelector(".tv-poster"))
          draw((P * (performance.now() % 10000)) / 10000);
      }, 1000 / 24);
  }
  enabled.addEventListener("change", update);
  document.addEventListener("visibilitychange", update);
  update();
})();
