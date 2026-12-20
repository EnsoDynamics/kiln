// Stands in for a slow test environment: the packaged Kiln proof steers and pauses Antigravity CLI while it runs.
await new Promise(resolve => setTimeout(resolve, 20_000));
console.log('warm-up finished');
