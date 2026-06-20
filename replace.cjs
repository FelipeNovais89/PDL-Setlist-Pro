const fs = require('fs');
const path = require('path');

const files = ['src/App.tsx', 'src/index.css'];

files.forEach(file => {
  let content = fs.readFileSync(file, 'utf8');
  content = content.replace(/bg-zinc-950/g, 'bg-blue-950');
  content = content.replace(/bg-zinc-900/g, 'bg-blue-900');
  content = content.replace(/bg-zinc-800/g, 'bg-blue-800');
  content = content.replace(/bg-zinc-700/g, 'bg-blue-700');
  content = content.replace(/border-zinc-800/g, 'border-blue-800');
  content = content.replace(/border-zinc-700/g, 'border-blue-700');
  content = content.replace(/text-zinc-500/g, 'text-blue-300');
  content = content.replace(/text-zinc-400/g, 'text-blue-200');
  content = content.replace(/bg-indigo-600/g, 'bg-yellow-500');
  content = content.replace(/hover:bg-indigo-500/g, 'hover:bg-yellow-400');
  content = content.replace(/text-indigo-500/g, 'text-yellow-500');
  content = content.replace(/text-indigo-400/g, 'text-yellow-400');
  content = content.replace(/ring-indigo-500/g, 'ring-yellow-500');
  content = content.replace(/shadow-indigo-500/g, 'shadow-yellow-500');
  content = content.replace(/text-white/g, 'text-blue-950');
  fs.writeFileSync(file, content);
});
console.log('Done');
