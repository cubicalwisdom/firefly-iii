function getOrigin(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function isHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSameOrigin(targetUrl, allowedOrigin) {
  return getOrigin(targetUrl) === allowedOrigin;
}

function installNavigationPolicy(win, appUrl, shell) {
  const allowedOrigin = getOrigin(appUrl);
  if (!allowedOrigin) {
    throw new Error(`Invalid app URL for navigation policy: ${appUrl}`);
  }

  const preventExternalNavigation = (event, targetUrl) => {
    if (isSameOrigin(targetUrl, allowedOrigin)) {
      return;
    }

    event.preventDefault();
    if (isHttpUrl(targetUrl)) {
      shell.openExternal(targetUrl).catch(console.error);
    }
  };

  win.webContents.on('will-navigate', preventExternalNavigation);
  win.webContents.on('will-redirect', preventExternalNavigation);

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isSameOrigin(url, allowedOrigin) && isHttpUrl(url)) {
      setImmediate(() => {
        shell.openExternal(url).catch(console.error);
      });
    }

    return { action: 'deny' };
  });
}

module.exports = {
  getOrigin,
  installNavigationPolicy,
  isSameOrigin
};
