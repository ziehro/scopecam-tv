// Scope Cam TV: the Cast receiver. The phone sends a WebRTC offer over the Cast channel; the video then
// comes straight from the phone over the local network. Kept to plain older JS for old Chromecasts.
(function () {
  'use strict';
  var NS = 'urn:x-cast:xyz.driftwest.scopecam';
  var BOOT = String(Date.now()) + Math.random().toString(36).slice(2, 6);
  var video = document.getElementById('v'), card = document.getElementById('card'), msg = document.getElementById('msg');
  var pc = null, show = 'live', playing = false, send = function () {};

  function paint() {
    var on = playing && show === 'live';
    video.className = on ? 'on' : '';
    card.className = on ? 'gone' : '';
    msg.textContent = show === 'none' ? 'Plug the camera into your phone'
      : show === 'paused' ? 'Paused: open Scope Cam on your phone' : 'Connecting to your phone…';
  }

  function close() {
    if (pc) { pc.ontrack = null; pc.onconnectionstatechange = null; pc.close(); }
    pc = null; playing = false; video.srcObject = null; paint();
  }

  // Resolves when every local address is known, or after 1.5 s.
  function gathered(p) {
    return new Promise(function (done) {
      if (p.iceGatheringState === 'complete') return done();
      p.addEventListener('icegatheringstatechange', function () { if (p.iceGatheringState === 'complete') done(); });
      setTimeout(done, 1500);
    });
  }

  function onOffer(m) {
    close();
    var p;
    try { p = pc = new RTCPeerConnection(); } catch (e) { return send({ t: 'error', id: m.id, why: String(e) }); }
    p.ontrack = function (e) {
      try { e.receiver.playoutDelayHint = 0; } catch (x) { /* older Chromecasts */ }
      video.srcObject = new MediaStream([e.track]);
      var r = video.play(); if (r && r.catch) r.catch(function () {});
    };
    p.setRemoteDescription({ type: 'offer', sdp: m.sdp })
      .then(function () { return p.createAnswer(); })
      .then(function (a) { return p.setLocalDescription(a); })
      .then(function () { return gathered(p); })
      .then(function () { if (p === pc) send({ t: 'answer', id: m.id, sdp: p.localDescription.sdp }); })
      .catch(function (e) { if (p === pc) send({ t: 'error', id: m.id, why: String(e) }); });
  }

  function receive(m) {
    if (typeof m === 'string') { try { m = JSON.parse(m); } catch (e) { return; } }
    if (!m) return;
    if (m.t === 'hello') send({ t: 'ready', boot: BOOT });
    else if (m.t === 'offer') onOffer(m);
    else if (m.t === 'status') { show = m.show; paint(); }
  }

  video.addEventListener('playing', function () { playing = true; paint(); });
  paint();

  if (window.scopeTestLink) { // the headless test on the build box
    send = window.scopeTestLink; window.scopeReceive = receive; return;
  }
  var ctx = cast.framework.CastReceiverContext.getInstance(), quit = 0;
  send = function (o) { ctx.sendCustomMessage(NS, undefined, o); };
  ctx.addCustomMessageListener(NS, function (e) { receive(e.data); });
  ctx.addEventListener(cast.framework.system.EventType.SENDER_CONNECTED, function () { clearTimeout(quit); });
  ctx.addEventListener(cast.framework.system.EventType.SENDER_DISCONNECTED, function () {
    clearTimeout(quit);
    // The phone went away without saying goodbye: give it a minute, then free the TV.
    quit = setTimeout(function () { if (!ctx.getSenders().length) ctx.stop(); }, 60000);
  });
  var o = new cast.framework.CastReceiverOptions();
  o.customNamespaces = {}; o.customNamespaces[NS] = cast.framework.system.MessageType.JSON;
  o.disableIdleTimeout = true; o.skipPlayersLoad = true; o.statusText = 'Scope Cam';
  ctx.start(o);
})();
