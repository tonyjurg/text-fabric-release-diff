"use strict";
importScripts("engine.js", "sources.js");
onmessage = async ({ data: [left, right] }) => {
  try {
    const report = await TF.compare(
      await Sources.open(left),
      await Sources.open(right),
      (name, i, total) => postMessage({ name, i, total }),
    );
    postMessage({ report });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
