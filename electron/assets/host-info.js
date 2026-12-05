(function () {
  'use strict';
  var api = window.posibli;
  var list = document.getElementById('addresses');
  var qr = document.getElementById('qr');
  var none = document.getElementById('none');
  var fwBtn = document.getElementById('firewall');
  var fwResult = document.getElementById('firewall-result');

  var messages = {
    exists: 'Windows is already set up to allow other devices.',
    added: 'Done. Other devices can now connect.',
    declined: 'No change was made. Other devices cannot connect until you allow it.',
    failed: 'Windows would not allow the change. Ask whoever manages this PC to allow the Posibli port in Windows Firewall.',
    skipped: 'Nothing to change on this system.'
  };

  function render(info) {
    list.textContent = '';
    if (!info.addresses.length) { none.hidden = false; qr.hidden = true; return; }
    none.hidden = true;
    info.addresses.forEach(function (a) {
      var li = document.createElement('li');
      if (a.likelyVirtual) li.className = 'virtual';
      var url = document.createElement('span'); url.className = 'url'; url.textContent = a.url;
      var via = document.createElement('span'); via.className = 'via'; via.textContent = a.interfaceName;
      var copy = document.createElement('button'); copy.type = 'button'; copy.className = 'secondary'; copy.textContent = 'Copy';
      copy.addEventListener('click', function () {
        navigator.clipboard.writeText(a.url).then(function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy'; }, 1500); });
      });
      li.appendChild(url); li.appendChild(via); li.appendChild(copy);
      list.appendChild(li);
    });
    if (info.qrDataUrl) { qr.src = info.qrDataUrl; qr.hidden = false; }
  }

  if (!api) { document.body.textContent = 'This page only works inside the Posibli app.'; return; }
  api.host.info().then(render, function (e) { fwResult.textContent = e.message; });
  fwBtn.addEventListener('click', function () {
    fwBtn.disabled = true; fwResult.textContent = 'Waiting for Windows...';
    api.host.openFirewall().then(function (r) { fwResult.textContent = messages[r] || r; }, function (e) { fwResult.textContent = e.message; })
      .then(function () { fwBtn.disabled = false; });
  });
}());
