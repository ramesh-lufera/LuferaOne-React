const fs = require('node:fs');
const path = require('node:path');

// On Windows, OneDrive placeholders can appear as links in readdir even
// though lstat identifies ordinary files and directories. Metro then calls
// readlink on them and fails with EINVAL before it can build a bundle.
if (process.platform === 'win32' && !fs.readdir.luferaChecked) {
  const readdir = fs.readdir;
  const root = __dirname + path.sep;
  fs.readdir = function readProjectDirectory(directory, options, callback) {
    if (!options?.withFileTypes || typeof directory !== 'string' ||
        !directory.startsWith(root) || options.encoding === 'buffer') {
      return readdir.apply(this, arguments);
    }

    return readdir(directory, options, (error, entries) => {
      if (error) return callback(error);
      for (const entry of entries) {
        if (!entry.isSymbolicLink()) continue;
        const file = path.join(entry.parentPath ?? directory, entry.name);
        const stat = fs.lstatSync(file, { throwIfNoEntry: false });
        if (!stat || stat.isSymbolicLink()) continue;
        entry.isSymbolicLink = () => false;
        entry.isDirectory = () => stat.isDirectory();
        entry.isFile = () => stat.isFile();
      }
      callback(null, entries);
    });
  };
  fs.readdir.luferaChecked = true;
}

const { getDefaultConfig } = require('expo/metro-config');
module.exports = getDefaultConfig(__dirname);
