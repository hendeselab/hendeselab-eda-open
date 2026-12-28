'use strict';

/**
 * electron-builder "afterPack" step: puts the icon, name and version of the app into the program
 * file. electron-builder's own way needs a download that Windows refuses to unpack without
 * administrator or developer rights, so that one is off (signAndEditExecutable).
 */
const fs = require('fs');
const path = require('path');

module.exports = async ({ appOutDir, packager }) => {
  const { NtExecutable, NtExecutableResource, Data, Resource } = await import('resedit');
  const { productName, productFilename, version, copyright } = packager.appInfo;
  const file = path.join(appOutDir, `${productFilename}.exe`);

  const exe = NtExecutable.from(fs.readFileSync(file));
  const res = NtExecutableResource.from(exe);
  const lang = 1033;

  const icon = Data.IconFile.from(fs.readFileSync(path.join(packager.projectDir, 'build', 'icon.ico')));
  const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
  Resource.IconGroupEntry.replaceIconsForResource(res.entries, group ? group.id : 1, group ? group.lang : lang, icon.icons.map((i) => i.data));

  const info = Resource.VersionInfo.fromEntries(res.entries)[0] || Resource.VersionInfo.createEmpty();
  const [a = 0, b = 0, c = 0] = version.split(/[.-]/).map((n) => Number(n) || 0);
  info.setFileVersion(a, b, c, 0, lang);
  info.setProductVersion(a, b, c, 0, lang);
  info.setStringValues(
    { lang, codepage: 1200 },
    {
      ProductName: productName,
      FileDescription: productName,
      CompanyName: productName,
      LegalCopyright: copyright,
      OriginalFilename: `${productFilename}.exe`,
      InternalName: productFilename,
    }
  );
  info.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));
};
