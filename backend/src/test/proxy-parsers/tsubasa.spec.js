import { expect } from 'chai';
import { describe, it } from 'mocha';
import { Base64 } from 'js-base64';

import $ from '@/core/app';
import { ProxyUtils } from '@/core/proxy-utils';
import { expectSubset, parseAll, parseOne } from './helpers';

const RELAY =
    'tsubasa://p%40ss:%2F%25@[2001:db8::1]:15300?transport=FAKETCP-AUTO&obfs=tls&sni=site.example&via=relay+%2B+secret&ip=10.9.0.2/24#%E4%B8%9C%E4%BA%AC';
const DIRECT =
    'tsubasa://pw@direct.example:443?transport=tcp&look=tls&sni=site.example';
const OTHER = 'socks5://user:pass@other.example:1080#Other';

describe('Tsubasa subscriptions', function () {
    it('imports mixed plaintext and Base64 subscriptions and preserves node options', function () {
        const raw = [RELAY, DIRECT, OTHER].join('\r\n');
        const proxies = parseAll(raw);
        expect(parseAll(Base64.encodeURI(raw))).to.deep.equal(proxies);
        expect(proxies).to.have.length(3);
        expectSubset(proxies[0], {
            type: 'tsubasa',
            name: '东京',
            server: '2001:db8::1',
            port: 15300,
            password: 'p@ss:/%',
            transport: 'faketcp-auto',
            obfs: 'tls',
            sni: 'site.example',
            via: 'relay + secret',
            ip: '10.9.0.2/24',
        });
        expectSubset(proxies[1], {
            name: 'direct.example:443',
            transport: 'tcp',
            look: 'tls',
            sni: 'site.example',
        });
    });

    it('round-trips edited nodes through URI and Yamabiko exports', function () {
        const proxies = parseAll([RELAY, DIRECT, OTHER].join('\n'));
        proxies[0].name = '东京 #1';
        const expected = proxies.slice(0, 2).map((proxy) => ({ ...proxy }));
        const links = ProxyUtils.produce(proxies, 'Yamabiko');
        expect(links.split('\n')).to.have.length(2);
        expect(parseAll(links)).to.deep.equal(expected);
        expect(
            parseAll(ProxyUtils.produce(proxies, 'URI')).map(
                (node) => node.type,
            ),
        ).to.deep.equal(['tsubasa', 'tsubasa', 'socks5']);
        expect(parseOne('tsubasa://pw@host.example:15300').transport).to.equal(
            'udp',
        );
    });

    it('filters out Tsubasa nodes from incompatible exports', function () {
        const raw = [RELAY, OTHER].join('\n');
        const opts = { 'include-unsupported-proxy': true };
        for (const target of ['mihomo', 'sing-box', 'V2Ray']) {
            const supported = ProxyUtils.produce(
                parseAll(OTHER),
                target,
                undefined,
                opts,
            );
            expect(
                ProxyUtils.produce(parseAll(raw), target, undefined, opts),
            ).to.equal(supported);
        }
        const json = ProxyUtils.produce(parseAll(raw), 'JSON');
        expect(JSON.parse(json).map((proxy) => proxy.type)).to.deep.equal([
            'tsubasa',
            'socks5',
        ]);
    });

    it('skips invalid nodes without logging credentials', function () {
        const invalid = [
            'host.example',
            'host.example:0',
            'host.example:65536',
            'host.example:443?transport=quic',
            'host.example:443?transport=tcp&via=relay-secret',
            'host.example:443?obfs=bogus',
            'host.example:443?look=quic',
            'host.example:443?look=tls&sni=site.example',
            'host.example:443?look=quic&sni=site.example&obfs=tls',
        ].map((endpoint) => `tsubasa://example-secret@${endpoint}`);
        const originalError = $.error;
        const errors = [];
        $.error = (message) => errors.push(message);
        try {
            expect(parseAll([...invalid, RELAY].join('\n'))).to.have.length(1);
            expect(errors).to.have.length(invalid.length);
            expect(
                errors.every((message) => message.includes('[redacted]')),
            ).to.equal(true);
            expect(errors.join('\n')).to.not.match(
                /example-secret|relay-secret/,
            );
        } finally {
            $.error = originalError;
        }
    });
});
