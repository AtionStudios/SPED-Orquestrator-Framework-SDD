// Local HTTP server that imitates the GitHub endpoints SPED uses: refs, archives, and raw files.
// Keeps skill tests offline and lets them publish new commits or corrupt a file on purpose.

import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';

/**
 * @summary Builds a tar buffer from { path, data, type, link } entries, using pax headers for long paths.
 * @pure true
 * @side-effect none
 * @sensitive false
 */
export function makeTar(entries) {
  const block = (path, data, type, link = '') => {
    const header = Buffer.alloc(512);
    header.write(path.slice(0, 100), 0);
    header.write('0000644\0', 100);
    header.write(`${data.length.toString(8).padStart(11, '0')}\0`, 124);
    header.write(type, 156);
    header.write(link, 157);
    header.write('ustar\0', 257);
    return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
  };
  const parts = entries.flatMap(({ path, data = '', type = '0', link }) => {
    const blocks = [];
    if (path.length > 100) {
      const body = ` path=${path}\n`;
      let length = body.length + 1;
      while (`${length}${body}`.length !== length) length += 1;
      blocks.push(block('pax', Buffer.from(`${length}${body}`), 'x'));
    }
    blocks.push(block(path, Buffer.from(data), type, link));
    return blocks;
  });
  return Buffer.concat([...parts, Buffer.alloc(1024)]);
}

/**
 * @summary Starts the server. `state.refs` maps ref names to commits and `state.commits` maps commits to files.
 * @pure false
 * @side-effect Network
 * @sensitive false
 */
export async function startFakeGithub(state) {
  const server = createServer((req, res) => {
    const url = decodeURIComponent(req.url);
    const refs = url.match(/^\/git\/(.+)\.git\/info\/refs/);
    const archive = url.match(/^\/archive\/[^/]+\/([^/]+)\/tar\.gz\/([0-9a-f]{40})$/);
    const raw = url.match(/^\/raw\/[^/]+\/[^/]+\/([0-9a-f]{40})\/(.+)$/);
    let body = null;
    if (refs) {
      body = `001e# service=git-upload-pack\n0000${Object.entries(state.refs)
        .map(([name, sha], idx) => `0040${sha} ${name}${idx === 0 ? '\0multi_ack' : ''}\n`).join('')}0000`;
    } else if (archive && state.commits[archive[2]]) {
      const files = state.commits[archive[2]].map((file) => ({ ...file, path: `${archive[1]}-x/${file.path}` }));
      body = gzipSync(makeTar(files));
    } else if (raw) {
      body = state.commits[raw[1]]?.find((file) => file.path === raw[2])?.data ?? null;
    }
    res.statusCode = body === null ? 404 : 200;
    res.end(body ?? 'not found');
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    hosts: { git: `${base}/git`, raw: `${base}/raw`, archive: `${base}/archive` },
    close: () => new Promise((resolve) => { server.closeAllConnections(); server.close(resolve); }),
  };
}
