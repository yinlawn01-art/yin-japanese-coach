const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("studio", {
  apiBase: `http://127.0.0.1:${process.env.STUDIO_PORT || "8765"}`,
  platform: process.platform,
});
