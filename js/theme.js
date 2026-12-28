/* Apply the saved theme before first paint to avoid a flash. tlight and tdark also give the menu the same tone as the page. */
try {
  var m = localStorage.getItem('pocketbook.theme') || 'light',
    t = m === 'dark' || m === 'tdark' ? 'dark' : 'light',
    r = document.documentElement;
  r.setAttribute('data-theme', t);
  if (m[0] === 't') r.setAttribute('data-sb', t);
} catch (e) {}
