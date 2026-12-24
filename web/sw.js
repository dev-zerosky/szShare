'use strict'

// Only the generated allowlist is cached. Never cache runtime requests or user data.
const cacheName = 'szshare-static-@revision'
const assets = new Set(/* static paths */[])
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    [...assets].map(path => new Request(path, {cache: 'reload', credentials: 'omit'}))
  )))
})
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('szshare-static-') && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()))
})
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin ||
      url.search || !assets.has(url.pathname)) return
  event.respondWith(caches.open(cacheName).then(async cache =>
    await cache.match(url.pathname) || fetch(event.request)))
})
