// Regenerate the fixed-camera animation. Only the JPEG sheets ship at runtime.
import { mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
const exe = './dist/bake/column' + (process.platform === 'win32' ? '.exe' : '');
function run(program, args) {
  const result = spawnSync(program, args, { cwd, windowsHide:true, stdio:'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Error(program+' failed with '+result.status);
}
mkdirSync(new URL('../dist/bake/',import.meta.url), {recursive:true});
run('rustc',['--edition','2021','-O','-C','target-cpu=native','tools/column.rs','-o',exe]);
run(exe,[]);
run('ffmpeg',['-v','error','-y','-framerate','24','-start_number','0','-i','dist/bake/f%03d.ppm',
  '-vf','tile=2x4','-frames:v','11','-q:v','3','-pix_fmt','yuvj444p',
  '-fps_mode','passthrough','-start_number','0','cloud%02d.jpg']);
