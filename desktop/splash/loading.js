'use strict';

(function () {
  var params = new URLSearchParams(location.search);
  var customMessage = params.get('message');
  var statusEl = document.getElementById('status');
  if (customMessage && statusEl) {
    statusEl.textContent = customMessage;
    return;
  }

  var messages = [
    'Starting R1 University…',
    'Preparing your workspace…',
    'Almost ready…',
  ];
  var i = 0;
  setInterval(function () {
    i = (i + 1) % messages.length;
    if (statusEl) statusEl.textContent = messages[i];
  }, 4000);
})();
