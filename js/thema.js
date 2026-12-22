// Licht, donker of automatisch (zoals de telefoon). Laadt vóór de stijl wordt getekend, zodat er niets knippert.
(function () {
  var lees = function () { try { return JSON.parse(localStorage.getItem('koopje.thema')); } catch (e) { return null; } };
  window.zetThema = function (keuze) {
    var html = document.documentElement;
    if (keuze === 'licht' || keuze === 'donker') html.dataset.thema = keuze; else delete html.dataset.thema;
    var donker = keuze === 'donker' || (keuze !== 'licht' && matchMedia('(prefers-color-scheme: dark)').matches);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = donker ? '#0c1714' : '#085041';
  };
  window.zetThema(lees());
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { window.zetThema(lees()); });
})();
