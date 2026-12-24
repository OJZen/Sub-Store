// Run as a Sub-Store file script. Set this to the name of your collection.
const source = {
  type: 'collection',
  name: 'my-collection',
  produceType: 'internal'
}

const [clashProxies, sourceProxies] = await Promise.all([
  produceArtifact({ ...source, platform: 'ClashMeta' }),
  produceArtifact({ ...source, platform: 'JSON' })
])

// This Concord outbound uses UDP and requires streams on the Tsubasa v2 server.
const tsubasaProxies = sourceProxies
  .filter(proxy =>
    proxy.type === 'tsubasa' &&
    (!proxy.transport || proxy.transport === 'udp') &&
    !proxy.look &&
    !proxy.via
  )
  .map(proxy => ({
    name: proxy.name,
    type: 'tsubasa',
    server: proxy.server,
    port: proxy.port,
    password: proxy.password,
    obfs: proxy.obfs === 'tls' || proxy.obfs === true,
    udp: proxy.udp ?? true
  }))

const proxies = [...clashProxies, ...tsubasaProxies].map(proxy =>
  Object.fromEntries(Object.entries(proxy).filter(([key]) => !key.startsWith('_')))
)

$content = ProxyUtils.yaml.safeDump({
  proxies,
  'proxy-groups': [{ name: 'PROXY', type: 'select', 'include-all': true }],
  rules: ['MATCH,PROXY']
})
