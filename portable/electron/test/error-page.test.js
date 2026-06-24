const assert = require('node:assert/strict');
const test = require('node:test');

const { renderErrorPage } = require('../src/error-page');

test('renderErrorPage escapes diagnostic text', () => {
  const html = renderErrorPage({
    phase: '<startup>',
    message: 'Failed <script>alert("x")</script>',
    phpPath: 'C:\\php\\<php>.exe',
    dataRoot: 'C:\\data\\& portable',
    exitCode: '<1>',
    output: 'stderr & stdout <tail>'
  });

  assert.match(html, /<!doctype html>/i);
  assert.match(html, /&lt;startup&gt;/);
  assert.match(html, /Failed &lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.match(html, /C:\\php\\&lt;php&gt;\.exe/);
  assert.match(html, /C:\\data\\&amp; portable/);
  assert.match(html, /&lt;1&gt;/);
  assert.match(html, /stderr &amp; stdout &lt;tail&gt;/);
  assert.doesNotMatch(html, /<script>alert/);
});
