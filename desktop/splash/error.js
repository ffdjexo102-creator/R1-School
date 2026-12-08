'use strict';

(function () {
  var params = new URLSearchParams(location.search);
  var reason = params.get('reason') || '';
  var code = params.get('code') || '';
  var description = params.get('description') || '';

  var titleEl = document.getElementById('title');
  var ledeEl = document.getElementById('lede');
  if (reason === 'server-exited') {
    titleEl.textContent = 'The local server stopped';
    ledeEl.textContent =
      'The R1 University server stopped unexpectedly. Your data is safe — restarting usually resolves this.';
  } else if (reason === 'restart-failed' || reason === 'start-failed') {
    titleEl.textContent = 'R1 University could not start';
    ledeEl.textContent =
      'The local server could not be started. Check the diagnostics below, then try again.';
  } else if (code) {
    ledeEl.textContent =
      'A page failed to load (' +
      code +
      (description ? ' — ' + description : '') +
      '). Your data is safe — retrying usually resolves this.';
  }

  var restartBtn = document.getElementById('restart');
  restartBtn.addEventListener('click', function () {
    restartBtn.disabled = true;
    restartBtn.textContent = 'Restarting…';
    var request =
      window.r1Desktop && window.r1Desktop.restartApp
        ? window.r1Desktop.restartApp()
        : Promise.reject(new Error('bridge unavailable'));
    request.catch(function () {
      location.reload();
    });
  });

  var detailsBtn = document.getElementById('details-toggle');
  var diag = document.getElementById('diag');
  var body = document.getElementById('diag-body');
  var loaded = false;
  function loadDiagnostics() {
    if (loaded || !window.r1Desktop || !window.r1Desktop.getDiagnostics) return;
    loaded = true;
    window.r1Desktop
      .getDiagnostics()
      .then(function (info) {
        var lines = info && info.log ? info.log : [];
        var header = 'mode: ' + ((info && info.mode) || '?') + '\n';
        if (code) header += 'load error code: ' + code + (description ? ' (' + description + ')' : '') + '\n';
        if (reason) header += 'reason: ' + reason + '\n';
        body.textContent =
          header + '\n--- server log (last 200 lines) ---\n' + (lines.join('\n') || '(no output)');
      })
      .catch(function () {
        body.textContent = 'Diagnostics unavailable.';
      });
  }
  detailsBtn.addEventListener('click', function () {
    var willShow = diag.classList.contains('hidden');
    diag.classList.toggle('hidden', !willShow);
    if (willShow) loadDiagnostics();
  });
})();
