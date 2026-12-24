import { isIPv6 } from '@/utils';
import { parseSafeIntegerValue, splitQueryPart } from './transport-path';

const URI_PREFIX = /^tsubasa:\/\//i;
const URI_PATTERN =
    /^tsubasa:\/\/(?:([^/?#\s]*)@)?(\[[^\]/?#@\s]+\]|[^:[\]/?#@%\\\s]+):(\d+)(?:\/[^?#\s]*)?(?:\?([^#]*))?(?:#([^\r\n]*))?$/i;
const TRANSPORTS = ['udp', 'tcp', 'faketcp', 'faketcp-auto'];

function getPort(value) {
    const port = parseSafeIntegerValue(value);
    if (!port || port > 65535) throw new Error('Invalid Tsubasa port');
    return port;
}

function formatHost(server) {
    if (!server || /[\s[\]/?#@\\]/.test(server)) {
        throw new Error('Invalid Tsubasa host');
    }
    const zoneIndex = server.indexOf('%');
    const address = zoneIndex === -1 ? server : server.slice(0, zoneIndex);
    if (isIPv6(address)) {
        const zone = zoneIndex === -1 ? '' : server.slice(zoneIndex + 1);
        return zone
            ? `[${address}%25${encodeURIComponent(zone)}]`
            : `[${address}]`;
    }
    if (server.includes(':') || zoneIndex !== -1) {
        throw new Error('Invalid Tsubasa host');
    }
    return server;
}

function getOptions({ transport, obfs, look, sni, via, ip }) {
    transport = String(transport || 'udp').toLowerCase();
    obfs = String(obfs || '').toLowerCase();
    look = String(look || '').toLowerCase();

    if (!TRANSPORTS.includes(transport) || (via && transport === 'tcp')) {
        throw new Error('Invalid Tsubasa transport');
    }
    if (!['', 'none', 'tls'].includes(obfs)) {
        throw new Error('Invalid Tsubasa obfs mode');
    }
    if (look) {
        const compatibleTransports =
            look === 'quic'
                ? ['udp', 'faketcp-auto']
                : look === 'tls'
                ? ['tcp', 'faketcp']
                : [];
        if (
            !sni ||
            obfs === 'tls' ||
            !compatibleTransports.includes(transport)
        ) {
            throw new Error('Invalid Tsubasa look options');
        }
    }
    return { transport, obfs, look, sni, via, ip };
}

export function isTsubasaURI(line) {
    return URI_PREFIX.test(line);
}

export function parseTsubasaURI(line) {
    const match = URI_PATTERN.exec(line);
    if (!match) throw new Error('Invalid Tsubasa URI');

    const [, userinfo = '', host, rawPort, query = '', fragment = ''] = match;
    const bracketed = host.startsWith('[');
    const server = bracketed ? decodeURIComponent(host.slice(1, -1)) : host;
    const formattedHost = formatHost(server);
    if (bracketed && !formattedHost.startsWith('[')) {
        throw new Error('Invalid Tsubasa IPv6 host');
    }

    // The upstream parser uses the first occurrence of each query parameter.
    const queryParams = Object.fromEntries(
        query
            .split('&')
            .reverse()
            .map((part) => {
                const { key, value } = splitQueryPart(part);
                return [key, value];
            }),
    );
    const options = getOptions(queryParams);
    const proxy = {
        type: 'tsubasa',
        name: decodeURIComponent(fragment) || `${host}:${rawPort}`,
        server,
        port: getPort(rawPort),
        password: decodeURIComponent(userinfo),
    };
    for (const [key, value] of Object.entries(options)) {
        if (value) proxy[key] = value;
    }
    return proxy;
}

export function produceTsubasaURI(proxy) {
    const host = formatHost(String(proxy.server ?? ''));
    const port = getPort(proxy.port);
    const options = getOptions(proxy);
    if (options.transport === 'udp') delete options.transport;

    const params = Object.entries(options)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
        .join('&');
    const userinfo = proxy.password
        ? `${encodeURIComponent(proxy.password)}@`
        : '';
    const query = params ? `?${params}` : '';
    return `tsubasa://${userinfo}${host}:${port}${query}#${encodeURIComponent(
        proxy.name,
    )}`;
}
