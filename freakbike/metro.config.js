// Metro config for the Freakbike app.
//
// The wall: this app lives inside the ThistleCAD repo, whose root node_modules
// holds a *web* React (plus react-dom, three, vite). If Metro were allowed to
// walk up the tree it could resolve a second React instance, which shows up on
// device as "Invalid hook call" and is miserable to debug over a bundle.
// Everything Freakbike needs is under freakbike/, so pin resolution here.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

config.watchFolders = [__dirname];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
config.resolver.disableHierarchicalLookup = true;

module.exports = config;
