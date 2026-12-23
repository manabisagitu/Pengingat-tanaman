// Pasang ikon daun dan warna tema ke proyek Android hasil "cap add android".
import { writeFileSync, readdirSync, rmSync, existsSync, readFileSync } from 'node:fs';

const res = 'android/app/src/main/res';
const leaf = (size, color, scale, shift) => `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp" android:height="${size}dp" android:viewportWidth="${size}" android:viewportHeight="${size}">
  <group android:scaleX="${scale}" android:scaleY="${scale}" android:translateX="${shift}" android:translateY="${shift}">
    <path android:fillColor="${color}" android:pathData="M20,4C10,4 4,9 4,15c0,1.5 0.400,2.800 1,3.900L3,21l1.400,1.400 2.200,-2.200C7.700,20.700 8.800,21 10,21 17,21 20,13 20,4zM7.500,16.500C10,12 13,10 16,9c-3,2 -5.500,4.500 -7.500,8.500z"/>
  </group>
</vector>
`;
writeFileSync(`${res}/drawable/ic_stat_leaf.xml`, leaf(24, '#FFFFFF', 1, 0));
writeFileSync(`${res}/drawable/leaf_fg.xml`, leaf(108, '#C6F94D', 2.4, 25));
writeFileSync(`${res}/values/leaf_colors.xml`, `<resources><color name="leaf_bg">#06231A</color></resources>\n`);

const icon = `<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/leaf_bg"/>
  <foreground android:drawable="@drawable/leaf_fg"/>
</adaptive-icon>
`;
for (const n of ['ic_launcher', 'ic_launcher_round']) writeFileSync(`${res}/mipmap-anydpi-v26/${n}.xml`, icon);

// Ganti gambar splash bawaan dengan warna tema.
for (const dir of readdirSync(res).filter(d => d.startsWith('drawable'))) {
  if (existsSync(`${res}/${dir}/splash.png`)) rmSync(`${res}/${dir}/splash.png`);
}
writeFileSync(`${res}/drawable/splash.xml`, `<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="#06231A"/></shape>\n`);
// Nomor versi naik tiap build.
const run = Number(process.env.GITHUB_RUN_NUMBER || 1);
const gradle = 'android/app/build.gradle';
writeFileSync(gradle, readFileSync(gradle, 'utf8')
  .replace(/versionCode \d+/, `versionCode ${run}`)
  .replace(/versionName "[^"]*"/, `versionName "1.0.${run}"`));
console.log('Ikon dan tema terpasang.');
