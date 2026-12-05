(function () {
  'use strict';
  var api = window.cashier;
  var $ = function (id) { return document.getElementById(id); };
  var msg = new URLSearchParams(location.search).get('msg');
  if (msg) { $('notice').textContent = msg; $('notice').hidden = false; }

  function showManual() {
    $('lead').hidden = true;
    $('manual').hidden = false;
    $('connect').disabled = false;
    $('search').disabled = false;
  }

  function busy(on) { $('connect').disabled = on; $('search').disabled = on; }

  $('connect').onclick = function () {
    $('error').textContent = '';
    busy(true);
    api.connect($('address').value).then(function (r) {
      if (!r.ok) { $('error').textContent = r.message || 'Could not connect.'; busy(false); }
    }, function (e) { $('error').textContent = e.message || 'Could not connect.'; busy(false); });
  };
  $('address').addEventListener('keydown', function (e) { if (e.key === 'Enter') $('connect').click(); });

  $('search').onclick = function () {
    $('error').textContent = 'Searching...';
    busy(true);
    api.search().then(function (r) {
      if (!r.found) { $('error').textContent = 'No back office found on this PC.'; busy(false); }
    }, function (e) { $('error').textContent = e.message || 'Search failed.'; busy(false); });
  };

  // Prefill the last address, then show the form. The main process already searched this PC before showing this page,
  // so when this page is up nothing was found.
  api.state().then(function (s) { if (s.saved) $('address').value = s.saved.replace(/^http:\/\//, ''); }, function () {}).then(showManual);
})();
