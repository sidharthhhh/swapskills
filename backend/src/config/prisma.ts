import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import dns from 'dns';
import net from 'net';
import * as dotenv from 'dotenv';

dotenv.config();

const connectionString = `${process.env.DATABASE_URL}`;
const fallbackResolver = new dns.Resolver();
fallbackResolver.setServers(['8.8.8.8', '1.1.1.1']);

/**
 * Custom DNS lookup that tries OS DNS first and falls back to 8.8.8.8/1.1.1.1
 * when local ISP/router DNS fails to resolve *.aws.neon.tech CNAMEs.
 */
function resilientLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void
): void {
  dns.lookup(hostname, options, (err, address, family) => {
    if (!err) {
      return callback(null, address, family);
    }
    fallbackResolver.resolve4(hostname, (resolveErr, addresses) => {
      if (resolveErr || !addresses || addresses.length === 0) {
        return callback(err, address, family);
      }
      if (options && (options as any).all) {
        return callback(
          null,
          addresses.map((addr) => ({ address: addr, family: 4 }))
        );
      }
      return callback(null, addresses[0], 4);
    });
  });
}

const pool = new Pool({
  connectionString,
  stream: () => {
    const socket = new net.Socket();
    const origConnect = socket.connect.bind(socket);
    (socket as any).connect = (portOrOpts: any, hostArg?: any, cb?: any) => {
      if (typeof portOrOpts === 'number' && typeof hostArg === 'string') {
        return origConnect({ port: portOrOpts, host: hostArg, lookup: resilientLookup as any }, cb);
      }
      return origConnect(portOrOpts, hostArg, cb);
    };
    return socket;
  },
});

const adapter = new PrismaPg(pool);

const prisma = new PrismaClient({ adapter });

export default prisma;
