/* share.js - Pulli sheet URL codec (classic script, IIFE)
   Wire format: base64url; byte0 version(1), byte1 loop count; per loop varint cell,
   byte count, first x/y bytes, zigzag varint dx/dy pairs, 4-byte dot mask.
   Points are quantised to 0..255; redundant collinear points dropped on encode.
   Decode matches /pulli-codec/codec.mjs; long inputs are simplified before packing.
   Browser ceiling: ES5 syntax + Uint8Array + typed arrays; no modules, no atob/btoa,
   no eval, no external deps. */
(function (root) {
  'use strict';

  var VERSION = 1;
  var MAX_LOOPS = 96;
  var MIN_PTS = 3;
  var MAX_PTS = 80;
  var COLLINEAR_TOL = 10;

  var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  var LOOKUP = [];
  (function () {
    var i;
    for (i = 0; i < 128; i++) LOOKUP[i] = -1;
    for (i = 0; i < B64.length; i++) LOOKUP[B64.charCodeAt(i)] = i;
  })();

  function err(msg) { return new Error(msg); }

  function isFiniteNum(v) {
    return typeof v === "number" && isFinite(v);
  }
  function isInt(v) {
    return isFiniteNum(v) && Math.floor(v) === v;
  }

  function quantize(v) {
    if (!isFiniteNum(v)) throw err("coordinate must be a finite number");
    if (v < 0 || v > 1) throw err("coordinate out of range: " + v);
    return Math.round(v * 255);
  }
  function dequantize(q) { return q / 255; }

  function zigzagEncode(n) { return n >= 0 ? n * 2 : -n * 2 - 1; }
  function zigzagDecode(v) { return (v >>> 1) ^ -(v & 1); }

  function writeVarint(buf, value) {
    if (!isInt(value) || value < 0) throw err("varint requires non-negative integer");
    while (value > 0x7f) {
      buf.push((value & 0x7f) | 0x80);
      value >>>= 7;
    }
    buf.push(value & 0x7f);
  }

  function readVarint(buf, st) {
    var result = 0;
    var shift = 0;
    var count = 0;
    while (true) {
      if (st.i >= buf.length) throw err("truncated varint");
      var b = buf[st.i++];
      if (count >= 10) throw err("varint too long");
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) break;
      shift += 7;
      count++;
      if (shift >= 63) throw err("varint overflow");
    }
    return result >>> 0;
  }

  function dropOnce(pts) {
    if (pts.length <= 2) {
      var out0 = [];
      var i;
      for (i = 0; i < pts.length; i++) out0.push([pts[i][0], pts[i][1]]);
      return out0;
    }
    var out = [[pts[0][0], pts[0][1]]];
    var i;
    for (i = 1; i < pts.length - 1; i++) {
      var a = out[out.length - 1];
      var b = pts[i];
      var c = pts[i + 1];
      if (b[0] === a[0] && b[1] === a[1]) continue;
      if (b[0] === c[0] && b[1] === c[1]) continue;
      var cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(cross) <= COLLINEAR_TOL) continue;
      out.push([b[0], b[1]]);
    }
    var last = pts[pts.length - 1];
    if (!(out[out.length - 1][0] === last[0] && out[out.length - 1][1] === last[1])) {
      out.push([last[0], last[1]]);
    }
    if (out.length >= 2 && out[out.length - 1][0] === out[out.length - 2][0] && out[out.length - 1][1] === out[out.length - 2][1]) {
      out.pop();
    }
    return out;
  }

  function dropRedundant(pts) {
    var cur = pts.map(function (p) { return [p[0], p[1]]; });
    var prev = null;
    while (prev === null || prev.length !== cur.length) {
      prev = cur;
      cur = dropOnce(cur);
    }
    return cur;
  }

  function simplifyDP(pts, eps) {
    var n = pts.length;
    if (n <= 2) {
      var out0 = [];
      var i0;
      for (i0 = 0; i0 < n; i0++) out0.push([pts[i0][0], pts[i0][1]]);
      return out0;
    }
    var keep = [];
    var i;
    for (i = 0; i < n; i++) keep[i] = false;
    keep[0] = true;
    keep[n - 1] = true;
    var stack = [[0, n - 1]];
    while (stack.length) {
      var se = stack.pop();
      var start = se[0];
      var end = se[1];
      var maxDist = 0;
      var idx = -1;
      var x1 = pts[start][0], y1 = pts[start][1];
      var x2 = pts[end][0], y2 = pts[end][1];
      var dx = x2 - x1, dy = y2 - y1;
      var segLenSq = dx * dx + dy * dy;
      var j;
      for (j = start + 1; j < end; j++) {
        var dist;
        if (segLenSq === 0) {
          var ddx = pts[j][0] - x1;
          var ddy = pts[j][1] - y1;
          dist = Math.sqrt(ddx * ddx + ddy * ddy);
        } else {
          var t = ((pts[j][0] - x1) * dx + (pts[j][1] - y1) * dy) / segLenSq;
          var projX = x1 + t * dx;
          var projY = y1 + t * dy;
          var edx = pts[j][0] - projX;
          var edy = pts[j][1] - projY;
          dist = Math.sqrt(edx * edx + edy * edy);
        }
        if (dist > maxDist) { maxDist = dist; idx = j; }
      }
      if (maxDist > eps && idx !== -1) {
        keep[idx] = true;
        stack.push([start, idx]);
        stack.push([idx, end]);
      }
    }
    var out = [];
    for (i = 0; i < n; i++) if (keep[i]) out.push([pts[i][0], pts[i][1]]);
    return out;
  }

  function subsampleUniform(pts, max) {
    if (pts.length <= max) {
      var out0 = [];
      var i0;
      for (i0 = 0; i0 < pts.length; i0++) out0.push([pts[i0][0], pts[i0][1]]);
      return out0;
    }
    var out = [];
    var i;
    for (i = 0; i < max; i++) {
      var idx = Math.round(i * (pts.length - 1) / (max - 1));
      out.push([pts[idx][0], pts[idx][1]]);
    }
    return out;
  }

  function simplifyPoints(pts) {
    var out = simplifyDP(pts, 1.5);
    if (out.length > 80) out = subsampleUniform(out, 80);
    return out;
  }

  function bytesToBase64Url(bytes) {
    var out = "";
    var i = 0;
    var len = bytes.length;
    while (i < len) {
      var b0 = bytes[i++];
      var b1 = i < len ? bytes[i++] : -1;
      var b2 = i < len ? bytes[i++] : -1;
      out += B64.charAt(b0 >> 2);
      out += B64.charAt(((b0 & 3) << 4) | (b1 >= 0 ? (b1 >> 4) : 0));
      if (b1 >= 0) {
        out += B64.charAt(((b1 & 15) << 2) | (b2 >= 0 ? (b2 >> 6) : 0));
        if (b2 >= 0) out += B64.charAt(b2 & 63);
      }
    }
    return out;
  }

  function base64UrlToBytes(str) {
    if (typeof str !== "string") throw err("token must be a string");
    if (str.length === 0) throw err("token must not be empty");
    var k;
    for (k = 0; k < str.length; k++) {
      var code = str.charCodeAt(k);
      if (code >= 128 || LOOKUP[code] < 0) throw err("invalid base64url character");
    }
    var out = [];
    var buffer = 0;
    var bits = 0;
    for (k = 0; k < str.length; k++) {
      buffer = (buffer << 6) | LOOKUP[str.charCodeAt(k)];
      bits += 6;
      if (bits >= 8) {
        bits -= 8;
        out.push((buffer >> bits) & 0xff);
      }
    }
    if (bits === 6) throw err("invalid base64 length");
    if (bits > 0 && (buffer & ((1 << bits) - 1)) !== 0) throw err("invalid base64 padding");
    return new Uint8Array(out);
  }

  function validateDots(dots) {
    if (!Array.isArray(dots)) throw err("dots must be an array");
    var i;
    for (i = 0; i < dots.length; i++) {
      var d = dots[i];
      if (!isInt(d) || d < 0 || d > 24) throw err("dot index out of range: " + d);
    }
  }

  function encode(sheet) {
    if (!sheet || typeof sheet !== "object") throw err("sheet must be an object");
    if (!Array.isArray(sheet.loops)) throw err("sheet.loops must be an array");
    if (sheet.loops.length > MAX_LOOPS) throw err("too many loops: " + sheet.loops.length);
    var buf = [];
    buf.push(VERSION);
    buf.push(sheet.loops.length);
    var li;
    for (li = 0; li < sheet.loops.length; li++) {
      var loop = sheet.loops[li];
      if (!loop || typeof loop !== "object") throw err("loop must be an object");
      if (!isInt(loop.cell) || loop.cell < 0) throw err("cell must be a non-negative integer");
      if (!Array.isArray(loop.pts)) throw err("loop.pts must be an array");
      if (loop.pts.length < 3) throw err("loop must have at least 3 points");
      var dots = loop.dots || [];
      validateDots(dots);
      var qpts = loop.pts.map(function (p) {
        if (!Array.isArray(p) || p.length !== 2) throw err("point must be [x,y]");
        return [quantize(p[0]), quantize(p[1])];
      });
      var simp = simplifyPoints(qpts);
      var dropped = dropRedundant(simp);
      var packed = (dropped.length >= 3) ? dropped : simp;
      if (packed.length > 80) packed = subsampleUniform(packed, 80);
      if (packed.length < 3) throw err("loop collapsed to fewer than 3 points");
      if (packed.length > 255) throw err("too many points after processing");
      writeVarint(buf, loop.cell);
      buf.push(packed.length);
      buf.push(packed[0][0]);
      buf.push(packed[0][1]);
      var px = packed[0][0], py = packed[0][1];
      var i;
      for (i = 1; i < packed.length; i++) {
        var dx = packed[i][0] - px;
        var dy = packed[i][1] - py;
        writeVarint(buf, zigzagEncode(dx));
        writeVarint(buf, zigzagEncode(dy));
        px = packed[i][0];
        py = packed[i][1];
      }
      var mask = 0;
      var di;
      for (di = 0; di < dots.length; di++) mask |= (1 << dots[di]);
      buf.push(mask & 0xff);
      buf.push((mask >>> 8) & 0xff);
      buf.push((mask >>> 16) & 0xff);
      buf.push((mask >>> 24) & 0xff);
    }
    return bytesToBase64Url(new Uint8Array(buf));
  }

  function decode(token) {
    var bytes = base64UrlToBytes(token);
    var buf = [];
    var bi;
    for (bi = 0; bi < bytes.length; bi++) buf.push(bytes[bi]);
    var st = { i: 0 };
    function rb() {
      if (st.i >= buf.length) throw err("truncated token");
      return buf[st.i++];
    }
    var version = rb();
    if (version !== VERSION) throw err("unsupported version: " + version);
    var loopCount = rb();
    if (loopCount > MAX_LOOPS) throw err("too many loops: " + loopCount);
    var loops = [];
    var l;
    for (l = 0; l < loopCount; l++) {
      var cell = readVarint(buf, st);
      var count = rb();
      if (count < 2 || count > MAX_PTS) throw err("point count out of range: " + count);
      var firstX = rb();
      var firstY = rb();
      var pts = [[dequantize(firstX), dequantize(firstY)]];
      var px = firstX, py = firstY;
      var p;
      for (p = 1; p < count; p++) {
        var dx = zigzagDecode(readVarint(buf, st));
        var dy = zigzagDecode(readVarint(buf, st));
        var x = px + dx;
        var y = py + dy;
        if (x < 0 || x > 255 || y < 0 || y > 255) throw err("decoded coordinate out of range");
        pts.push([dequantize(x), dequantize(y)]);
        px = x;
        py = y;
      }
      if (st.i + 4 > buf.length) throw err("truncated dots");
      var mask = buf[st.i] | (buf[st.i + 1] << 8) | (buf[st.i + 2] << 16) | (buf[st.i + 3] << 24);
      st.i += 4;
      var dots = [];
      var d;
      for (d = 0; d < 25; d++) if (mask & (1 << d)) dots.push(d);
      loops.push({ cell: cell, pts: pts, dots: dots });
    }
    if (st.i !== buf.length) throw err("trailing bytes: " + (buf.length - st.i));
    return { loops: loops };
  }

  function currentBase() {
    var loc = root.location || {};
    if (typeof loc.href === "string" && loc.href.length) {
      var href = loc.href;
      var hi = href.indexOf("#");
      if (hi >= 0) href = href.slice(0, hi);
      return href;
    }
    var origin = loc.origin;
    if (typeof origin !== "string" || !origin.length) {
      var proto = (typeof loc.protocol === "string" && loc.protocol) ? loc.protocol : "http:";
      if (proto.charAt(proto.length - 1) !== ":") proto += ":";
      var host = "";
      if (typeof loc.host === "string" && loc.host.length) host = loc.host;
      else {
        host = (typeof loc.hostname === "string" && loc.hostname) ? loc.hostname : "localhost";
        if (loc.port) host += ":" + loc.port;
      }
      origin = proto + "//" + host;
    }
    var path = (typeof loc.pathname === "string") ? loc.pathname : "/";
    if (!path.length) path = "/";
    var search = (typeof loc.search === "string") ? loc.search : "";
    return origin + path + search;
  }

  function linkFor(sheet) {
    var token = encode(sheet);
    return currentBase() + "#s=" + token;
  }

  function read() {
    try {
      var loc = root.location;
      if (!loc) return null;
      var hash = loc.hash;
      if (typeof hash !== "string") return null;
      var h = hash;
      if (h.charAt(0) === "#") h = h.slice(1);
      if (h.length === 0) return null;
      var token = null;
      if (h.indexOf("s=") === 0) {
        token = h.slice(2);
        var amp = token.indexOf("&");
        if (amp >= 0) token = token.slice(0, amp);
      } else {
        var parts = h.split("&");
        var i;
        for (i = 0; i < parts.length; i++) {
          if (parts[i].indexOf("s=") === 0) { token = parts[i].slice(2); break; }
        }
      }
      if (typeof token !== "string" || token.length === 0) return null;
      var sheet = decode(token);
      if (!sheet || typeof sheet !== "object" || !Array.isArray(sheet.loops)) return null;
      return { sheet: sheet };
    } catch (e) {
      return null;
    }
  }

  // Compute largest prefix of loops (worst-case loop) fitting ~2000 chars.
  function genWorstPts(count) {
    var pts = [];
    var x = 0, y = 0;
    var i;
    for (i = 0; i < count; i++) {
      if (i % 2 === 0) { x = Math.min(255, x + 30); }
      else { y = Math.min(255, y + 30); }
      if (x >= 255 && y >= 255) { x = 0; y = 0; }
      pts.push([x / 255, y / 255]);
    }
    return pts;
  }

  var MAX_LOOPS_FOR_LINK = (function () {
    var worstPts = genWorstPts(MAX_PTS);
    var base = "http://example.com/pulli/#s=";
    var maxN = 0;
    var n;
    for (n = 1; n <= MAX_LOOPS; n++) {
      var sheet = { loops: [] };
      var i;
      for (i = 0; i < n; i++) {
        sheet.loops.push({ cell: i, pts: worstPts.map(function (p) { return [p[0], p[1]]; }), dots: [0, 24] });
      }
      var url;
      try { url = base + encode(sheet); }
      catch (e) { break; }
      if (url.length <= 2000) maxN = n; else break;
    }
    if (maxN < 1) maxN = 1;
    return maxN;
  })();

  root.PulliShare = {
    encode: encode,
    decode: decode,
    linkFor: linkFor,
    read: read,
    MAX_LOOPS_FOR_LINK: MAX_LOOPS_FOR_LINK
  };
})(typeof window !== "undefined" ? window : (typeof global !== "undefined" ? global : this));
