/* privacy.html and terms.html: show the support email from js/config.js where the pages mention it. */
(function () {
  var mail = (window.LIMPA_CONFIG || {}).supportEmail;
  if (!mail) return;
  var spans = document.querySelectorAll('[data-support-email]');
  for (var i = 0; i < spans.length; i++) {
    var a = document.createElement('a'); a.href = 'mailto:' + mail; a.textContent = mail;
    spans[i].textContent = ''; spans[i].appendChild(a);
  }
})();
