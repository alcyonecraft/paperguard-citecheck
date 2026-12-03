document.getElementById("open-panel").addEventListener("click", async () => {
  if (chrome.sidePanel && chrome.windows) {
    const win = await chrome.windows.getCurrent();
    await chrome.sidePanel.open({ windowId: win.id });
    window.close();
  }
});
