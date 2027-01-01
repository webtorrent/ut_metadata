import fixtures from 'webtorrent-fixtures'
import bencode from 'bencode'
import Protocol from 'bittorrent-protocol'
import test from 'tape'
import utMetadata from '../index.js'

const { leavesMetadata, sintel } = fixtures

const id1 = Buffer.from('01234567890123456789')
const id2 = Buffer.from('12345678901234567890')

test('fetch()', t => {
  t.plan(3)

  const wire1 = new Protocol()
  const wire2 = new Protocol()
  wire1.pipe(wire2).pipe(wire1)

  wire1.use(utMetadata(leavesMetadata.torrent)) // wire1 already has metadata
  wire2.use(utMetadata()) // wire2 does not

  wire2.ut_metadata.fetch()

  wire2.ut_metadata.on('metadata', _metadata => {
    // got metadata!
    t.equal(
      _metadata.toString('hex'),
      bencode.encode({
        info: bencode.decode(leavesMetadata.torrent).info
      }).toString('hex')
    )
  })

  wire2.on('handshake', (infoHash, peerId, extensions) => {
    wire2.handshake(leavesMetadata.parsedTorrent.infoHash, id2)
  })

  wire2.on('extended', ext => {
    if (ext === 'handshake') {
      t.pass('got extended handshake')
    } else if (ext === 'ut_metadata') {
      t.pass('got extended ut_metadata message')
      // this is emitted for consistency's sake, but it's ignored
      // by the user since the ut_metadata package handles the
      // complexities internally
    } else {
      t.fail('unexpected handshake type')
    }
  })

  wire1.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
})

test('fetch() from peer without metadata', t => {
  t.plan(2)

  const wire1 = new Protocol()
  const wire2 = new Protocol()
  wire1.pipe(wire2).pipe(wire1)

  wire1.use(utMetadata()) // neither wire has metadata
  wire2.use(utMetadata())

  wire2.ut_metadata.fetch()

  wire2.ut_metadata.on('metadata', () => {
    t.fail('No "metadata" event should fire')
  })

  wire1.ut_metadata.onMessage = () => {
    t.fail('No messages should be sent to wire1')
    // No messages should be sent because wire1 never sent metadata_size
    // in the extended handshake, so he doesn't have metadata
  }

  wire2.ut_metadata.on('warning', () => {
    t.pass('got warning about peer missing metadata')
  })

  wire2.on('handshake', (infoHash, peerId, extensions) => {
    wire2.handshake(leavesMetadata.parsedTorrent.infoHash, id2)
  })

  wire2.on('extended', ext => {
    if (ext === 'handshake') {
      t.pass('got extended handshake')
    } else if (ext === 'ut_metadata') {
      t.fail('should not get extended ut_metadata message')
    } else {
      t.fail('unexpected handshake type')
    }
  })

  wire1.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
})

test('fetch when peer gets metadata later (setMetadata)', t => {
  t.plan(3)

  const wire1 = new Protocol()
  const wire2 = new Protocol()

  wire1.pipe(wire2).pipe(wire1)

  wire1.use(utMetadata()) // wire1 starts without metadata

  process.nextTick(() => {
    // wire1 gets metadata later
    wire1.ut_metadata.setMetadata(leavesMetadata.torrent)

    process.nextTick(() => {
      // wire2 does not start with metadata,
      // but connects to wire1 after it gets metadata
      wire2.use(utMetadata())
      wire2.ut_metadata.fetch()

      wire2.ut_metadata.on('metadata', _metadata => {
        // got metadata!
        t.equal(
          _metadata.toString('hex'),
          bencode.encode({
            info: bencode.decode(leavesMetadata.torrent).info
          }).toString('hex')
        )
      })

      wire2.on('handshake', (infoHash, peerId, extensions) => {
        wire2.handshake(leavesMetadata.parsedTorrent.infoHash, id2)
      })

      wire2.on('extended', ext => {
        if (ext === 'handshake') {
          t.pass('got extended handshake')
        } else if (ext === 'ut_metadata') {
          t.pass('got extended ut_metadata message')
          // this is emitted for consistency's sake, but it's ignored
          // by the user since the ut_metadata package handles the
          // complexities internally
        } else {
          t.fail('unexpected handshake type')
        }
      })

      wire1.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
    })
  })
})

test('fetch() large torrent', t => {
  t.plan(4)

  const wire1 = new Protocol()
  const wire2 = new Protocol()
  wire1.pipe(wire2).pipe(wire1)

  wire1.use(utMetadata(sintel.torrent)) // wire1 already has metadata
  wire2.use(utMetadata()) // wire2 does not

  wire2.ut_metadata.fetch()

  wire2.ut_metadata.on('metadata', _metadata => {
    // got metadata!
    t.equal(
      _metadata.toString('hex'),
      bencode.encode({
        info: bencode.decode(sintel.torrent).info
      }).toString('hex')
    )
  })

  wire2.on('handshake', (infoHash, peerId, extensions) => {
    wire2.handshake(sintel.parsedTorrent.infoHash, id2)
  })

  wire2.on('extended', ext => {
    if (ext === 'handshake') {
      t.pass('got extended handshake')
    } else if (ext === 'ut_metadata') {
      // note: this should get called twice,
      // once for each block of the sintel metadata
      t.pass('got extended ut_metadata message')

      // this is emitted for consistency's sake, but it's ignored
      // by the user since the ut_metadata package handles the
      // complexities internally
    } else {
      t.fail('unexpected handshake type')
    }
  })

  wire1.handshake(sintel.parsedTorrent.infoHash, id1)
})

test('discard invalid metadata', t => {
  t.plan(1)

  const wire1 = new Protocol()
  const wire2 = new Protocol()
  wire1.pipe(wire2).pipe(wire1)

  const invalidMetadata = Buffer.from(leavesMetadata.torrent)
  invalidMetadata[55] = 65 // mess up a byte in the info block

  wire1.use(utMetadata(invalidMetadata))
  wire2.use(utMetadata())

  wire2.ut_metadata.fetch()

  wire2.ut_metadata.on('metadata', () => {
    t.fail('No "metadata" event should fire')
  })

  wire2.ut_metadata.on('warning', () => {
    t.pass('got warning because peer sent reject too much')
  })

  wire2.on('handshake', (infoHash, peerId, extensions) => {
    wire2.handshake(leavesMetadata.parsedTorrent.infoHash, id2)
  })

  wire1.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
})

test('stop receiving data after cancel', t => {
  t.plan(1)

  const wire1 = new Protocol()
  const wire2 = new Protocol()

  wire1.pipe(wire2).pipe(wire1)

  wire1.use(utMetadata(sintel.torrent))
  wire2.use(utMetadata())

  wire2.ut_metadata.once('metadata', () => {
    t.fail('No "metadata" event should fire')
  })

  wire2.once('handshake', (infoHash, peerId, extensions) => {
    wire2.handshake(sintel.parsedTorrent.infoHash, id2)
    wire2.ut_metadata.fetch()
  })

  wire2.on('extended', ext => {
    if (ext === 'ut_metadata') {
      wire2.ut_metadata.cancel()
    }
  })

  wire1.handshake(sintel.parsedTorrent.infoHash, id1)

  process.nextTick(() => t.pass('no metadata received'))
})

// A peer that does not use this package
function connect (t, metadata, onConnect, { m = { ut_metadata: 3 }, ...handshake } = {}) {
  const wire = new Protocol()
  const peer = new Protocol()
  wire.pipe(peer).pipe(wire)
  wire.use(utMetadata(metadata))
  wire.ut_metadata.on('warning', () => {})
  if (!metadata) wire.ut_metadata.fetch()

  const messages = []
  peer._sendExtendedHandshake = () => peer.extended(0, { m, ...handshake })
  peer.on('extended', (ext, message) => { if (ext !== 'handshake') messages.push(message) })
  peer.on('handshake', () => peer.handshake(leavesMetadata.parsedTorrent.infoHash, id2))
  wire.once('extended', () => {
    const send = (message, trailer = Buffer.alloc(0)) => {
      peer.extended('ut_metadata', Buffer.concat([message ? bencode.encode(message) : Buffer.alloc(0), trailer]))
    }
    setTimeout(() => {
      messages.length = 0
      onConnect(send, messages)
      setTimeout(() => {
        t.notOk(wire.destroyed, 'the connection stays open')
        wire.destroy()
        peer.destroy()
        t.end()
      }, 100)
    }, 50)
  })
  wire.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
}

test('ignore an empty message', t => {
  connect(t, leavesMetadata.torrent, send => send(null))
})

test('ignore a request from a peer that cannot receive ut_metadata messages', t => {
  connect(t, leavesMetadata.torrent, send => send({ msg_type: 0, piece: 0 }), { m: {} })
})

test('ignore data that is not in the metadata', t => {
  connect(t, null, send => {
    send({ msg_type: 1, piece: 9000 }, Buffer.alloc(100))
    send({ msg_type: 1, piece: -1 }, Buffer.alloc(100))
    send({ msg_type: 1 }, Buffer.alloc(100))
    send({ msg_type: 1, piece: 0 }, Buffer.alloc(501))
  }, { metadata_size: 500 })
})

test('ignore data from a peer that did not send the size of the metadata', t => {
  connect(t, null, send => {
    send({ msg_type: 1, piece: 0 }, Buffer.alloc(100))
    send({ msg_type: 1, piece: 0 })
  })
})

test('reject a request for a piece that does not exist', t => {
  connect(t, leavesMetadata.torrent, (send, messages) => {
    for (const piece of [1, 9000, -1]) send({ msg_type: 0, piece })
    setTimeout(() => {
      t.deepEqual(messages.map(message => bencode.decode(message)), [1, 9000, -1].map(piece => ({ msg_type: 2, piece })))
    }, 50)
  })
})

test('fetch() from a peer that gets the metadata after the connection starts', t => {
  t.plan(2)

  const wire1 = new Protocol()
  const wire2 = new Protocol()
  wire1.pipe(wire2).pipe(wire1)
  wire1.use(utMetadata())
  wire2.use(utMetadata())
  wire1.extendedHandshake.p = 6881
  wire1.ut_metadata.on('warning', () => {})
  wire2.ut_metadata.on('warning', () => {})
  wire2.ut_metadata.fetch()

  wire2.ut_metadata.on('metadata', metadata => {
    t.equal(metadata.toString('hex'), bencode.encode({ info: bencode.decode(leavesMetadata.torrent).info }).toString('hex'))
    t.equal(wire2.peerExtendedHandshake.p, 6881, 'the second handshake keeps the other values')
  })
  wire2.once('extended', () => wire1.ut_metadata.setMetadata(leavesMetadata.torrent))

  wire2.on('handshake', () => wire2.handshake(leavesMetadata.parsedTorrent.infoHash, id2))
  wire1.handshake(leavesMetadata.parsedTorrent.infoHash, id1)
})
