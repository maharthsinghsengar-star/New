// Always landscape. Runs before anything is drawn, so even the loading screen comes up the right way round.
// A phone held upright gets the whole page turned on its side; no rotation, setting or permission is needed.
window.fitGame = () => {
  const D = document.documentElement, B = document.body, coarse = matchMedia('(pointer:coarse)').matches, iw = D.clientWidth, ih = D.clientHeight, up = coarse && ih > iw;
  const W = up ? ih : iw, H = up ? iw : ih, w = Math.floor(Math.min(W, H * 16 / 9)), h = Math.round(w * 9 / 16), S = document.getElementById('stage').style;
  if (coarse) B.classList.add('touch'); B.classList.toggle('up', up); B.classList.toggle('small', w < 760);
  B.style.width = up ? W + 'px' : ''; B.style.height = up ? H + 'px' : ''; B.style.left = up ? iw + 'px' : '';
  S.width = w + 'px'; S.height = h + 'px'; S.left = Math.round((W - w) / 2) + 'px'; S.top = Math.round((H - h) / 2) + 'px';
  B.style.setProperty('--k', Math.max(.8, Math.min(1.5, w / 1180)).toFixed(3)); B.style.setProperty('--h', H + 'px'); return { up, w, h };
};
fitGame();
