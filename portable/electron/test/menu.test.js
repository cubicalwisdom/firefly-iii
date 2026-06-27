const assert = require('node:assert/strict');
const test = require('node:test');

const { buildApplicationMenuTemplate } = require('../src/menu');

test('application menu exposes Home in File and View menus', () => {
  const loadedUrls = [];
  const appUrl = 'http://127.0.0.1:45678';
  const template = buildApplicationMenuTemplate({
    appUrl,
    getMainWindow: () => ({
      loadURL: async (url) => {
        loadedUrls.push(url);
      }
    })
  });

  const fileMenu = template.find((item) => item.label === 'File');
  const viewMenu = template.find((item) => item.label === 'View');

  const fileHome = fileMenu.submenu.find((item) => item.label === 'Home');
  const viewHome = viewMenu.submenu.find((item) => item.label === 'Home');

  assert.equal(typeof fileHome.click, 'function');
  assert.equal(typeof viewHome.click, 'function');

  fileHome.click();
  viewHome.click();

  assert.deepEqual(loadedUrls, [`${appUrl}/`, `${appUrl}/`]);
});
