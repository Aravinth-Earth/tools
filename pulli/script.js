/*
 * Pulli — a quiet dot sheet.
 *
 * One rule carries the whole game: a stroke must close around at least one
 * dot without ever crossing itself. Everything else is restraint — no clock,
 * no level, no number on screen. Every loop that closes is stamped into the
 * sheet underneath, and the sheet is kept in this browser between visits.
 *
 * A kolam line is drawn around pulli (dots); this is one small adapted rule
 * from that practice, not the tradition itself.
 */
(function () {
  'use strict';

  var STORE_KEY = 'pulli.sheet.v1';
  var CORRUPT_KEY = 'pulli.sheet.corrupt.v1';
  var CORRUPT_MSG = 'The saved sheet could not be read. It was set aside; starting fresh.';
  var REFUSED_MSG = 'This browser refused to store the sheet. It lasts this visit.';
  var storageBroken = false;        // localStorage threw at probe/load/save
  var loadMessage = '';             // visible note for a corrupt/dropped load
  var sheetStamp = 0;             // savedAt of the stored sheet at last load/save/sync
  var baselineLoops = [];         // loops array as last loaded/saved from storage
  var sceneStale = false;         // a merge changed loops mid-stroke; re-render on next down
  var DOTS = 3;                 // dots per side of the current sheet's grid
  var DOT_MIN = 0.2;            // first dot, as a fraction of the cell
  var DOT_SPAN = 0.6;           // distance from first dot to last
  var MAX_LOOPS = 96;           // a full sheet stops taking loops
  var MIN_POINTS = 5;
  var SAMPLE = 1.5;             // px between recorded points
  var GEOM_EPS = 0.0001;        // cell-normalised tolerance for hit tests
  // A hand following the guide can double back a few pixels at the pen tip.
  // Ignore the last 8 recorded points (~12px) when testing a new segment
  // against earlier geometry, so that wiggle is not called a crossing. Real
  // crossings further back are still caught, and the close-on-start 2% rule
  // in segmentsCross() is untouched.
  var FORGIVE_TAIL = 8;
  var CROSS_MSG = 'Crossed your line — try staying outside it';

  // 16 validated motifs (rounded to 3 decimals), offline-first; see /tmp/opencode/pulli-motifs/motifs.json
  // 36 grid-derived motifs (rounded to 3 decimals): each is the half-spacing
  // boundary of a connected dot cluster. Generated + validated offline.
  var MOTIFS_BY_GRID = {"3":[[[4],[0.612,0.35,0.634,0.355,0.648,0.372,0.649,0.395,0.65,0.418,0.65,0.441,0.65,0.464,0.65,0.487,0.65,0.509,0.65,0.532,0.65,0.555,0.65,0.578,0.65,0.601,0.649,0.624,0.638,0.643,0.616,0.649,0.593,0.649,0.571,0.65,0.548,0.65,0.525,0.65,0.502,0.65,0.479,0.65,0.456,0.65,0.434,0.65,0.411,0.65,0.388,0.65,0.366,0.645,0.352,0.628,0.351,0.605,0.35,0.582,0.35,0.559,0.35,0.536,0.35,0.513,0.35,0.491,0.35,0.468,0.35,0.445,0.35,0.422,0.35,0.399,0.351,0.376,0.362,0.357,0.384,0.351,0.407,0.351,0.429,0.35,0.452,0.35,0.475,0.35,0.498,0.35,0.521,0.35,0.544,0.35,0.566,0.35,0.589,0.35]],[[1],[0.612,0.05,0.634,0.055,0.648,0.072,0.649,0.095,0.65,0.118,0.65,0.141,0.65,0.164,0.65,0.187,0.65,0.209,0.65,0.232,0.65,0.255,0.65,0.278,0.65,0.301,0.649,0.324,0.638,0.343,0.616,0.349,0.593,0.349,0.571,0.35,0.548,0.35,0.525,0.35,0.502,0.35,0.479,0.35,0.456,0.35,0.434,0.35,0.411,0.35,0.388,0.35,0.366,0.345,0.352,0.328,0.351,0.305,0.35,0.282,0.35,0.259,0.35,0.236,0.35,0.213,0.35,0.191,0.35,0.168,0.35,0.145,0.35,0.122,0.35,0.099,0.351,0.076,0.362,0.057,0.384,0.051,0.407,0.051,0.429,0.05,0.452,0.05,0.475,0.05,0.498,0.05,0.521,0.05,0.544,0.05,0.566,0.05,0.589,0.05]],[[3],[0.312,0.35,0.334,0.355,0.348,0.372,0.349,0.395,0.35,0.418,0.35,0.441,0.35,0.464,0.35,0.487,0.35,0.509,0.35,0.532,0.35,0.555,0.35,0.578,0.35,0.601,0.349,0.624,0.338,0.643,0.316,0.649,0.293,0.649,0.271,0.65,0.248,0.65,0.225,0.65,0.202,0.65,0.179,0.65,0.156,0.65,0.134,0.65,0.111,0.65,0.088,0.65,0.066,0.645,0.052,0.628,0.051,0.605,0.05,0.582,0.05,0.559,0.05,0.536,0.05,0.513,0.05,0.491,0.05,0.468,0.05,0.445,0.05,0.422,0.05,0.399,0.051,0.376,0.062,0.357,0.084,0.351,0.107,0.351,0.129,0.35,0.152,0.35,0.175,0.35,0.198,0.35,0.221,0.35,0.244,0.35,0.266,0.35,0.289,0.35]],[[0,1,2],[0.073,0.35,0.05,0.328,0.05,0.291,0.05,0.254,0.05,0.217,0.05,0.18,0.05,0.143,0.05,0.106,0.05,0.069,0.077,0.05,0.114,0.05,0.151,0.05,0.188,0.05,0.225,0.05,0.262,0.05,0.299,0.05,0.335,0.05,0.372,0.05,0.409,0.05,0.446,0.05,0.483,0.05,0.52,0.05,0.557,0.05,0.594,0.05,0.631,0.05,0.668,0.05,0.705,0.05,0.742,0.05,0.779,0.05,0.816,0.05,0.853,0.05,0.89,0.05,0.927,0.05,0.95,0.072,0.95,0.109,0.95,0.146,0.95,0.183,0.95,0.22,0.95,0.257,0.95,0.294,0.95,0.331,0.923,0.35,0.886,0.35,0.849,0.35,0.812,0.35,0.775,0.35,0.738,0.35,0.701,0.35,0.665,0.35,0.628,0.35,0.591,0.35,0.554,0.35,0.517,0.35,0.48,0.35,0.443,0.35,0.406,0.35,0.369,0.35,0.332,0.35,0.295,0.35,0.258,0.35,0.221,0.35,0.184,0.35,0.147,0.35,0.11,0.35]],[[1,4,7],[0.627,0.05,0.65,0.072,0.65,0.109,0.65,0.146,0.65,0.183,0.65,0.22,0.65,0.257,0.65,0.294,0.65,0.331,0.65,0.368,0.65,0.405,0.65,0.442,0.65,0.479,0.65,0.516,0.65,0.553,0.65,0.59,0.65,0.627,0.65,0.664,0.65,0.7,0.65,0.737,0.65,0.774,0.65,0.811,0.65,0.848,0.65,0.885,0.65,0.922,0.632,0.95,0.595,0.95,0.558,0.95,0.521,0.95,0.484,0.95,0.447,0.95,0.41,0.95,0.373,0.95,0.35,0.928,0.35,0.891,0.35,0.854,0.35,0.817,0.35,0.78,0.35,0.743,0.35,0.706,0.35,0.669,0.35,0.632,0.35,0.595,0.35,0.558,0.35,0.521,0.35,0.484,0.35,0.447,0.35,0.41,0.35,0.373,0.35,0.336,0.35,0.3,0.35,0.263,0.35,0.226,0.35,0.189,0.35,0.152,0.35,0.115,0.35,0.078,0.368,0.05,0.405,0.05,0.442,0.05,0.479,0.05,0.516,0.05,0.553,0.05,0.59,0.05]],[[3,4,5],[0.073,0.65,0.05,0.628,0.05,0.591,0.05,0.554,0.05,0.517,0.05,0.48,0.05,0.443,0.05,0.406,0.05,0.369,0.077,0.35,0.114,0.35,0.151,0.35,0.188,0.35,0.225,0.35,0.262,0.35,0.299,0.35,0.335,0.35,0.372,0.35,0.409,0.35,0.446,0.35,0.483,0.35,0.52,0.35,0.557,0.35,0.594,0.35,0.631,0.35,0.668,0.35,0.705,0.35,0.742,0.35,0.779,0.35,0.816,0.35,0.853,0.35,0.89,0.35,0.927,0.35,0.95,0.372,0.95,0.409,0.95,0.446,0.95,0.483,0.95,0.52,0.95,0.557,0.95,0.594,0.95,0.631,0.923,0.65,0.886,0.65,0.849,0.65,0.812,0.65,0.775,0.65,0.738,0.65,0.701,0.65,0.665,0.65,0.628,0.65,0.591,0.65,0.554,0.65,0.517,0.65,0.48,0.65,0.443,0.65,0.406,0.65,0.369,0.65,0.332,0.65,0.295,0.65,0.258,0.65,0.221,0.65,0.184,0.65,0.147,0.65,0.11,0.65]],[[3,4,5,6,7,8],[0.05,0.373,0.082,0.35,0.128,0.35,0.174,0.35,0.221,0.35,0.267,0.35,0.313,0.35,0.36,0.35,0.406,0.35,0.452,0.35,0.499,0.35,0.545,0.35,0.591,0.35,0.638,0.35,0.684,0.35,0.73,0.35,0.777,0.35,0.823,0.35,0.869,0.35,0.916,0.35,0.95,0.371,0.95,0.417,0.95,0.463,0.95,0.51,0.95,0.556,0.95,0.602,0.95,0.649,0.95,0.695,0.95,0.741,0.95,0.788,0.95,0.834,0.95,0.88,0.95,0.927,0.918,0.95,0.872,0.95,0.826,0.95,0.779,0.95,0.733,0.95,0.687,0.95,0.64,0.95,0.594,0.95,0.548,0.95,0.501,0.95,0.455,0.95,0.409,0.95,0.362,0.95,0.316,0.95,0.27,0.95,0.223,0.95,0.177,0.95,0.131,0.95,0.084,0.95,0.05,0.929,0.05,0.883,0.05,0.837,0.05,0.79,0.05,0.744,0.05,0.698,0.05,0.651,0.05,0.605,0.05,0.559,0.05,0.512,0.05,0.466,0.05,0.42]],[[0,1,2,3,6,7,8],[0.05,0.073,0.109,0.05,0.183,0.05,0.257,0.05,0.331,0.05,0.405,0.05,0.479,0.05,0.553,0.05,0.627,0.05,0.7,0.05,0.774,0.05,0.848,0.05,0.922,0.05,0.95,0.105,0.95,0.179,0.95,0.253,0.95,0.327,0.891,0.35,0.817,0.35,0.743,0.35,0.669,0.35,0.595,0.35,0.521,0.35,0.447,0.35,0.373,0.35,0.35,0.409,0.35,0.483,0.35,0.557,0.35,0.631,0.414,0.65,0.488,0.65,0.562,0.65,0.635,0.65,0.709,0.65,0.783,0.65,0.857,0.65,0.931,0.65,0.95,0.714,0.95,0.788,0.95,0.862,0.949,0.935,0.882,0.95,0.808,0.95,0.734,0.95,0.66,0.95,0.586,0.95,0.512,0.95,0.438,0.95,0.365,0.95,0.291,0.95,0.217,0.95,0.143,0.95,0.069,0.95,0.05,0.886,0.05,0.812,0.05,0.738,0.05,0.665,0.05,0.591,0.05,0.517,0.05,0.443,0.05,0.369,0.05,0.295,0.05,0.221,0.05,0.147]],[[0,3,6,7,8],[0.327,0.05,0.35,0.091,0.35,0.146,0.35,0.202,0.35,0.257,0.35,0.313,0.35,0.368,0.35,0.423,0.35,0.479,0.35,0.534,0.35,0.59,0.356,0.644,0.409,0.65,0.465,0.65,0.52,0.65,0.576,0.65,0.631,0.65,0.686,0.65,0.742,0.65,0.797,0.65,0.853,0.65,0.908,0.65,0.95,0.672,0.95,0.728,0.95,0.783,0.95,0.839,0.95,0.894,0.941,0.947,0.886,0.95,0.831,0.95,0.775,0.95,0.72,0.95,0.665,0.95,0.609,0.95,0.554,0.95,0.498,0.95,0.443,0.95,0.387,0.95,0.332,0.95,0.277,0.95,0.221,0.95,0.166,0.95,0.11,0.95,0.056,0.944,0.05,0.891,0.05,0.835,0.05,0.78,0.05,0.724,0.05,0.669,0.05,0.614,0.05,0.558,0.05,0.503,0.05,0.447,0.05,0.392,0.05,0.336,0.05,0.281,0.05,0.226,0.05,0.17,0.05,0.115,0.053,0.06,0.105,0.05,0.16,0.05,0.216,0.05,0.271,0.05]],[[0],[0.312,0.05,0.334,0.055,0.348,0.072,0.349,0.095,0.35,0.118,0.35,0.141,0.35,0.164,0.35,0.187,0.35,0.209,0.35,0.232,0.35,0.255,0.35,0.278,0.35,0.301,0.349,0.324,0.338,0.343,0.316,0.349,0.293,0.349,0.271,0.35,0.248,0.35,0.225,0.35,0.202,0.35,0.179,0.35,0.156,0.35,0.134,0.35,0.111,0.35,0.088,0.35,0.066,0.345,0.052,0.328,0.051,0.305,0.05,0.282,0.05,0.259,0.05,0.236,0.05,0.213,0.05,0.191,0.05,0.168,0.05,0.145,0.05,0.122,0.05,0.099,0.051,0.076,0.062,0.057,0.084,0.051,0.107,0.051,0.129,0.05,0.152,0.05,0.175,0.05,0.198,0.05,0.221,0.05,0.244,0.05,0.266,0.05,0.289,0.05]],[[2],[0.912,0.05,0.934,0.055,0.948,0.072,0.949,0.095,0.95,0.118,0.95,0.141,0.95,0.164,0.95,0.187,0.95,0.209,0.95,0.232,0.95,0.255,0.95,0.278,0.95,0.301,0.949,0.324,0.938,0.343,0.916,0.349,0.893,0.349,0.871,0.35,0.848,0.35,0.825,0.35,0.802,0.35,0.779,0.35,0.756,0.35,0.734,0.35,0.711,0.35,0.688,0.35,0.666,0.345,0.652,0.328,0.651,0.305,0.65,0.282,0.65,0.259,0.65,0.236,0.65,0.213,0.65,0.191,0.65,0.168,0.65,0.145,0.65,0.122,0.65,0.099,0.651,0.076,0.662,0.057,0.684,0.051,0.707,0.051,0.729,0.05,0.752,0.05,0.775,0.05,0.798,0.05,0.821,0.05,0.844,0.05,0.866,0.05,0.889,0.05]],[[8],[0.912,0.65,0.934,0.655,0.948,0.672,0.949,0.695,0.95,0.718,0.95,0.741,0.95,0.764,0.95,0.787,0.95,0.809,0.95,0.832,0.95,0.855,0.95,0.878,0.95,0.901,0.949,0.924,0.938,0.943,0.916,0.949,0.893,0.949,0.871,0.95,0.848,0.95,0.825,0.95,0.802,0.95,0.779,0.95,0.756,0.95,0.734,0.95,0.711,0.95,0.688,0.95,0.666,0.945,0.652,0.928,0.651,0.905,0.65,0.882,0.65,0.859,0.65,0.836,0.65,0.813,0.65,0.791,0.65,0.768,0.65,0.745,0.65,0.722,0.65,0.699,0.651,0.676,0.662,0.657,0.684,0.651,0.707,0.651,0.729,0.65,0.752,0.65,0.775,0.65,0.798,0.65,0.821,0.65,0.844,0.65,0.866,0.65,0.889,0.65]]],"4":[[[5],[0.483,0.3,0.5,0.312,0.5,0.335,0.5,0.358,0.5,0.381,0.5,0.403,0.5,0.426,0.5,0.449,0.5,0.472,0.497,0.494,0.476,0.5,0.453,0.5,0.431,0.5,0.408,0.5,0.385,0.5,0.362,0.5,0.34,0.5,0.317,0.5,0.3,0.488,0.3,0.465,0.3,0.442,0.3,0.419,0.3,0.397,0.3,0.374,0.3,0.351,0.3,0.328,0.303,0.306,0.324,0.3,0.347,0.3,0.369,0.3,0.392,0.3,0.415,0.3,0.438,0.3,0.46,0.3]],[[10],[0.683,0.5,0.7,0.512,0.7,0.535,0.7,0.558,0.7,0.581,0.7,0.603,0.7,0.626,0.7,0.649,0.7,0.672,0.697,0.694,0.676,0.7,0.653,0.7,0.631,0.7,0.608,0.7,0.585,0.7,0.562,0.7,0.54,0.7,0.517,0.7,0.5,0.688,0.5,0.665,0.5,0.642,0.5,0.619,0.5,0.597,0.5,0.574,0.5,0.551,0.5,0.528,0.503,0.506,0.524,0.5,0.547,0.5,0.569,0.5,0.592,0.5,0.615,0.5,0.638,0.5,0.66,0.5]],[[1],[0.483,0.1,0.5,0.112,0.5,0.135,0.5,0.158,0.5,0.181,0.5,0.203,0.5,0.226,0.5,0.249,0.5,0.272,0.497,0.294,0.476,0.3,0.453,0.3,0.431,0.3,0.408,0.3,0.385,0.3,0.362,0.3,0.34,0.3,0.317,0.3,0.3,0.288,0.3,0.265,0.3,0.242,0.3,0.219,0.3,0.197,0.3,0.174,0.3,0.151,0.3,0.128,0.303,0.106,0.324,0.1,0.347,0.1,0.369,0.1,0.392,0.1,0.415,0.1,0.438,0.1,0.46,0.1]],[[5,6,9,10],[0.3,0.31,0.318,0.3,0.343,0.3,0.368,0.3,0.393,0.3,0.417,0.3,0.442,0.3,0.467,0.3,0.492,0.3,0.516,0.3,0.541,0.3,0.566,0.3,0.591,0.3,0.615,0.3,0.64,0.3,0.665,0.3,0.69,0.3,0.7,0.318,0.7,0.343,0.7,0.368,0.7,0.393,0.7,0.417,0.7,0.442,0.7,0.467,0.7,0.492,0.7,0.516,0.7,0.541,0.7,0.566,0.7,0.591,0.7,0.615,0.7,0.64,0.7,0.665,0.7,0.69,0.682,0.7,0.657,0.7,0.632,0.7,0.607,0.7,0.583,0.7,0.558,0.7,0.533,0.7,0.508,0.7,0.484,0.7,0.459,0.7,0.434,0.7,0.409,0.7,0.385,0.7,0.36,0.7,0.335,0.7,0.31,0.7,0.3,0.682,0.3,0.657,0.3,0.632,0.3,0.607,0.3,0.583,0.3,0.558,0.3,0.533,0.3,0.508,0.3,0.484,0.3,0.459,0.3,0.434,0.3,0.409,0.3,0.385,0.3,0.36,0.3,0.335]],[[4,5,6,7],[0.11,0.5,0.1,0.475,0.1,0.444,0.1,0.413,0.1,0.382,0.1,0.351,0.1,0.32,0.115,0.3,0.146,0.3,0.177,0.3,0.208,0.3,0.239,0.3,0.27,0.3,0.301,0.3,0.332,0.3,0.363,0.3,0.394,0.3,0.425,0.3,0.456,0.3,0.487,0.3,0.518,0.3,0.549,0.3,0.58,0.3,0.611,0.3,0.642,0.3,0.673,0.3,0.704,0.3,0.735,0.3,0.766,0.3,0.797,0.3,0.828,0.3,0.859,0.3,0.89,0.3,0.9,0.325,0.9,0.356,0.9,0.387,0.9,0.418,0.9,0.449,0.9,0.48,0.885,0.5,0.854,0.5,0.823,0.5,0.792,0.5,0.761,0.5,0.73,0.5,0.699,0.5,0.668,0.5,0.637,0.5,0.606,0.5,0.575,0.5,0.544,0.5,0.513,0.5,0.482,0.5,0.451,0.5,0.42,0.5,0.389,0.5,0.358,0.5,0.327,0.5,0.296,0.5,0.265,0.5,0.234,0.5,0.203,0.5,0.172,0.5,0.141,0.5]],[[1,5,9,13],[0.49,0.1,0.5,0.125,0.5,0.156,0.5,0.187,0.5,0.218,0.5,0.249,0.5,0.28,0.5,0.311,0.5,0.342,0.5,0.373,0.5,0.404,0.5,0.435,0.5,0.466,0.5,0.497,0.5,0.528,0.5,0.559,0.5,0.59,0.5,0.621,0.5,0.652,0.5,0.683,0.5,0.714,0.5,0.745,0.5,0.776,0.5,0.807,0.5,0.838,0.5,0.869,0.496,0.898,0.465,0.9,0.434,0.9,0.403,0.9,0.372,0.9,0.341,0.9,0.31,0.9,0.3,0.875,0.3,0.844,0.3,0.813,0.3,0.782,0.3,0.751,0.3,0.72,0.3,0.689,0.3,0.658,0.3,0.627,0.3,0.596,0.3,0.565,0.3,0.534,0.3,0.503,0.3,0.472,0.3,0.441,0.3,0.41,0.3,0.379,0.3,0.348,0.3,0.317,0.3,0.286,0.3,0.255,0.3,0.224,0.3,0.193,0.3,0.162,0.3,0.131,0.304,0.102,0.335,0.1,0.366,0.1,0.397,0.1,0.428,0.1,0.459,0.1]],[[4,5,6,7,8,9,10,11],[0.1,0.31,0.131,0.3,0.168,0.3,0.205,0.3,0.243,0.3,0.28,0.3,0.317,0.3,0.354,0.3,0.392,0.3,0.429,0.3,0.466,0.3,0.503,0.3,0.541,0.3,0.578,0.3,0.615,0.3,0.652,0.3,0.69,0.3,0.727,0.3,0.764,0.3,0.801,0.3,0.839,0.3,0.876,0.3,0.9,0.317,0.9,0.354,0.9,0.392,0.9,0.429,0.9,0.466,0.9,0.503,0.9,0.541,0.9,0.578,0.9,0.615,0.9,0.652,0.9,0.69,0.869,0.7,0.832,0.7,0.795,0.7,0.757,0.7,0.72,0.7,0.683,0.7,0.646,0.7,0.608,0.7,0.571,0.7,0.534,0.7,0.497,0.7,0.459,0.7,0.422,0.7,0.385,0.7,0.348,0.7,0.31,0.7,0.273,0.7,0.236,0.7,0.199,0.7,0.161,0.7,0.124,0.7,0.1,0.683,0.1,0.646,0.1,0.608,0.1,0.571,0.1,0.534,0.1,0.497,0.1,0.459,0.1,0.422,0.1,0.385,0.1,0.348]],[[0,2,3,4,7,8,11,12,13,14,15],[0.29,0.1,0.3,0.168,0.3,0.242,0.3,0.317,0.3,0.391,0.3,0.465,0.3,0.54,0.3,0.614,0.3,0.689,0.367,0.7,0.441,0.7,0.516,0.7,0.59,0.7,0.664,0.7,0.7,0.657,0.7,0.583,0.7,0.508,0.7,0.434,0.7,0.36,0.681,0.3,0.607,0.3,0.533,0.3,0.5,0.254,0.5,0.18,0.501,0.106,0.573,0.1,0.647,0.1,0.722,0.1,0.796,0.1,0.87,0.1,0.9,0.149,0.9,0.223,0.9,0.298,0.9,0.372,0.9,0.446,0.9,0.521,0.9,0.595,0.9,0.669,0.9,0.744,0.9,0.818,0.9,0.893,0.829,0.9,0.755,0.9,0.68,0.9,0.606,0.9,0.532,0.9,0.457,0.9,0.383,0.9,0.308,0.9,0.234,0.9,0.16,0.9,0.1,0.881,0.1,0.807,0.1,0.733,0.1,0.658,0.1,0.584,0.1,0.509,0.1,0.435,0.1,0.361,0.1,0.286,0.1,0.212,0.1,0.137,0.141,0.1,0.215,0.1]],[[0,4,8,12,13,14,15],[0.29,0.1,0.3,0.143,0.3,0.193,0.3,0.242,0.3,0.292,0.3,0.342,0.3,0.391,0.3,0.441,0.3,0.491,0.3,0.54,0.3,0.59,0.3,0.639,0.3,0.689,0.343,0.7,0.392,0.7,0.442,0.7,0.492,0.7,0.541,0.7,0.591,0.7,0.64,0.7,0.69,0.7,0.74,0.7,0.789,0.7,0.839,0.7,0.889,0.7,0.9,0.742,0.9,0.792,0.9,0.841,0.9,0.891,0.855,0.9,0.806,0.9,0.756,0.9,0.706,0.9,0.657,0.9,0.607,0.9,0.558,0.9,0.508,0.9,0.458,0.9,0.409,0.9,0.359,0.9,0.309,0.9,0.26,0.9,0.21,0.9,0.161,0.9,0.111,0.9,0.1,0.857,0.1,0.808,0.1,0.758,0.1,0.708,0.1,0.659,0.1,0.609,0.1,0.56,0.1,0.51,0.1,0.46,0.1,0.411,0.1,0.361,0.1,0.311,0.1,0.262,0.1,0.212,0.1,0.162,0.1,0.113,0.141,0.1,0.19,0.1,0.24,0.1]],[[0],[0.283,0.1,0.3,0.112,0.3,0.135,0.3,0.158,0.3,0.181,0.3,0.203,0.3,0.226,0.3,0.249,0.3,0.272,0.297,0.294,0.276,0.3,0.253,0.3,0.231,0.3,0.208,0.3,0.185,0.3,0.162,0.3,0.14,0.3,0.117,0.3,0.1,0.288,0.1,0.265,0.1,0.242,0.1,0.219,0.1,0.197,0.1,0.174,0.1,0.151,0.1,0.128,0.103,0.106,0.124,0.1,0.147,0.1,0.169,0.1,0.192,0.1,0.215,0.1,0.238,0.1,0.26,0.1]],[[3],[0.883,0.1,0.9,0.112,0.9,0.135,0.9,0.158,0.9,0.181,0.9,0.203,0.9,0.226,0.9,0.249,0.9,0.272,0.897,0.294,0.876,0.3,0.853,0.3,0.831,0.3,0.808,0.3,0.785,0.3,0.762,0.3,0.74,0.3,0.717,0.3,0.7,0.288,0.7,0.265,0.7,0.242,0.7,0.219,0.7,0.197,0.7,0.174,0.7,0.151,0.7,0.128,0.703,0.106,0.724,0.1,0.747,0.1,0.769,0.1,0.792,0.1,0.815,0.1,0.838,0.1,0.86,0.1]],[[15],[0.883,0.7,0.9,0.712,0.9,0.735,0.9,0.758,0.9,0.781,0.9,0.803,0.9,0.826,0.9,0.849,0.9,0.872,0.897,0.894,0.876,0.9,0.853,0.9,0.831,0.9,0.808,0.9,0.785,0.9,0.762,0.9,0.74,0.9,0.717,0.9,0.7,0.888,0.7,0.865,0.7,0.842,0.7,0.819,0.7,0.797,0.7,0.774,0.7,0.751,0.7,0.728,0.703,0.706,0.724,0.7,0.747,0.7,0.769,0.7,0.792,0.7,0.815,0.7,0.838,0.7,0.86,0.7]]],"5":[[[12],[0.566,0.425,0.575,0.443,0.575,0.466,0.575,0.489,0.575,0.513,0.575,0.536,0.575,0.56,0.563,0.575,0.54,0.575,0.516,0.575,0.493,0.575,0.47,0.575,0.446,0.575,0.425,0.569,0.425,0.546,0.425,0.522,0.425,0.499,0.425,0.475,0.425,0.452,0.426,0.429,0.448,0.425,0.472,0.425,0.495,0.425,0.519,0.425,0.542,0.425]],[[11],[0.416,0.425,0.425,0.443,0.425,0.466,0.425,0.489,0.425,0.513,0.425,0.536,0.425,0.56,0.413,0.575,0.39,0.575,0.366,0.575,0.343,0.575,0.32,0.575,0.296,0.575,0.275,0.569,0.275,0.546,0.275,0.522,0.275,0.499,0.275,0.475,0.275,0.452,0.276,0.429,0.298,0.425,0.322,0.425,0.345,0.425,0.369,0.425,0.392,0.425]],[[7],[0.566,0.275,0.575,0.293,0.575,0.316,0.575,0.339,0.575,0.363,0.575,0.386,0.575,0.41,0.563,0.425,0.54,0.425,0.516,0.425,0.493,0.425,0.47,0.425,0.446,0.425,0.425,0.419,0.425,0.396,0.425,0.372,0.425,0.349,0.425,0.325,0.425,0.302,0.426,0.279,0.448,0.275,0.472,0.275,0.495,0.275,0.519,0.275,0.542,0.275]],[[11,12,13],[0.281,0.575,0.275,0.556,0.275,0.533,0.275,0.51,0.275,0.487,0.275,0.464,0.275,0.441,0.284,0.425,0.307,0.425,0.33,0.425,0.353,0.425,0.376,0.425,0.398,0.425,0.421,0.425,0.444,0.425,0.467,0.425,0.49,0.425,0.513,0.425,0.536,0.425,0.559,0.425,0.582,0.425,0.605,0.425,0.628,0.425,0.65,0.425,0.673,0.425,0.696,0.425,0.719,0.425,0.725,0.444,0.725,0.467,0.725,0.49,0.725,0.513,0.725,0.536,0.725,0.559,0.716,0.575,0.693,0.575,0.67,0.575,0.647,0.575,0.624,0.575,0.602,0.575,0.579,0.575,0.556,0.575,0.533,0.575,0.51,0.575,0.487,0.575,0.464,0.575,0.441,0.575,0.418,0.575,0.395,0.575,0.372,0.575,0.35,0.575,0.327,0.575,0.304,0.575]],[[7,12,17],[0.569,0.275,0.575,0.294,0.575,0.317,0.575,0.34,0.575,0.363,0.575,0.386,0.575,0.409,0.575,0.432,0.575,0.455,0.575,0.478,0.575,0.5,0.575,0.523,0.575,0.546,0.575,0.569,0.575,0.592,0.575,0.615,0.575,0.638,0.575,0.661,0.575,0.684,0.575,0.707,0.568,0.725,0.545,0.725,0.522,0.725,0.5,0.725,0.477,0.725,0.454,0.725,0.431,0.725,0.425,0.706,0.425,0.683,0.425,0.66,0.425,0.637,0.425,0.614,0.425,0.591,0.425,0.568,0.425,0.545,0.425,0.522,0.425,0.5,0.425,0.477,0.425,0.454,0.425,0.431,0.425,0.408,0.425,0.385,0.425,0.362,0.425,0.339,0.425,0.316,0.425,0.293,0.432,0.275,0.455,0.275,0.478,0.275,0.5,0.275,0.523,0.275,0.546,0.275]],[[6,7,11,12],[0.275,0.281,0.294,0.275,0.317,0.275,0.34,0.275,0.363,0.275,0.386,0.275,0.409,0.275,0.432,0.275,0.455,0.275,0.478,0.275,0.5,0.275,0.523,0.275,0.546,0.275,0.569,0.275,0.575,0.294,0.575,0.317,0.575,0.34,0.575,0.363,0.575,0.386,0.575,0.409,0.575,0.432,0.575,0.455,0.575,0.478,0.575,0.5,0.575,0.523,0.575,0.546,0.575,0.569,0.556,0.575,0.533,0.575,0.51,0.575,0.487,0.575,0.464,0.575,0.441,0.575,0.418,0.575,0.395,0.575,0.372,0.575,0.35,0.575,0.327,0.575,0.304,0.575,0.281,0.575,0.275,0.556,0.275,0.533,0.275,0.51,0.275,0.487,0.275,0.464,0.275,0.441,0.275,0.418,0.275,0.395,0.275,0.372,0.275,0.35,0.275,0.327,0.275,0.304]],[[10,11,12,13,14],[0.131,0.575,0.125,0.551,0.125,0.523,0.125,0.495,0.125,0.467,0.125,0.439,0.142,0.425,0.169,0.425,0.197,0.425,0.225,0.425,0.253,0.425,0.281,0.425,0.309,0.425,0.337,0.425,0.365,0.425,0.393,0.425,0.421,0.425,0.449,0.425,0.477,0.425,0.505,0.425,0.533,0.425,0.561,0.425,0.589,0.425,0.617,0.425,0.645,0.425,0.673,0.425,0.701,0.425,0.729,0.425,0.757,0.425,0.785,0.425,0.813,0.425,0.841,0.425,0.869,0.425,0.875,0.449,0.875,0.477,0.875,0.505,0.875,0.533,0.875,0.561,0.858,0.575,0.831,0.575,0.803,0.575,0.775,0.575,0.747,0.575,0.719,0.575,0.691,0.575,0.663,0.575,0.635,0.575,0.607,0.575,0.579,0.575,0.551,0.575,0.523,0.575,0.495,0.575,0.467,0.575,0.439,0.575,0.411,0.575,0.383,0.575,0.355,0.575,0.327,0.575,0.299,0.575,0.271,0.575,0.243,0.575,0.215,0.575,0.187,0.575,0.159,0.575]],[[5,6,7,8,9,10,11,12,13,14],[0.125,0.281,0.154,0.275,0.187,0.275,0.219,0.275,0.252,0.275,0.285,0.275,0.317,0.275,0.35,0.275,0.383,0.275,0.415,0.275,0.448,0.275,0.481,0.275,0.513,0.275,0.546,0.275,0.579,0.275,0.611,0.275,0.644,0.275,0.677,0.275,0.709,0.275,0.742,0.275,0.775,0.275,0.808,0.275,0.84,0.275,0.873,0.276,0.875,0.308,0.875,0.34,0.875,0.373,0.875,0.406,0.875,0.438,0.875,0.471,0.875,0.504,0.875,0.536,0.875,0.569,0.846,0.575,0.813,0.575,0.781,0.575,0.748,0.575,0.715,0.575,0.683,0.575,0.65,0.575,0.617,0.575,0.585,0.575,0.552,0.575,0.519,0.575,0.487,0.575,0.454,0.575,0.421,0.575,0.389,0.575,0.356,0.575,0.323,0.575,0.291,0.575,0.258,0.575,0.225,0.575,0.192,0.575,0.16,0.575,0.127,0.574,0.125,0.542,0.125,0.51,0.125,0.477,0.125,0.444,0.125,0.412,0.125,0.379,0.125,0.346,0.125,0.314]],[[0,1,3,4,5,6,8,9,10,11,13,14,15,16,17,18,19,20,21,22,23,24],[0.125,0.131,0.182,0.125,0.243,0.125,0.303,0.125,0.364,0.125,0.424,0.127,0.425,0.188,0.425,0.248,0.425,0.309,0.425,0.37,0.425,0.43,0.425,0.491,0.425,0.552,0.464,0.575,0.525,0.575,0.575,0.562,0.575,0.501,0.575,0.441,0.575,0.38,0.575,0.319,0.575,0.259,0.575,0.198,0.575,0.137,0.625,0.125,0.686,0.125,0.747,0.125,0.807,0.125,0.868,0.125,0.875,0.181,0.875,0.242,0.875,0.302,0.875,0.363,0.875,0.424,0.875,0.484,0.875,0.545,0.875,0.606,0.875,0.666,0.875,0.727,0.875,0.788,0.875,0.848,0.839,0.875,0.778,0.875,0.718,0.875,0.657,0.875,0.596,0.875,0.536,0.875,0.475,0.875,0.414,0.875,0.354,0.875,0.293,0.875,0.232,0.875,0.172,0.875,0.125,0.859,0.125,0.798,0.125,0.737,0.125,0.677,0.125,0.616,0.125,0.555,0.125,0.495,0.125,0.434,0.125,0.373,0.125,0.313,0.125,0.252,0.125,0.192]],[[0],[0.266,0.125,0.275,0.143,0.275,0.166,0.275,0.189,0.275,0.213,0.275,0.236,0.275,0.26,0.263,0.275,0.24,0.275,0.216,0.275,0.193,0.275,0.17,0.275,0.146,0.275,0.125,0.269,0.125,0.246,0.125,0.222,0.125,0.199,0.125,0.175,0.125,0.152,0.126,0.129,0.148,0.125,0.172,0.125,0.195,0.125,0.219,0.125,0.242,0.125]],[[4],[0.866,0.125,0.875,0.143,0.875,0.166,0.875,0.189,0.875,0.213,0.875,0.236,0.875,0.26,0.863,0.275,0.84,0.275,0.816,0.275,0.793,0.275,0.77,0.275,0.746,0.275,0.725,0.269,0.725,0.246,0.725,0.222,0.725,0.199,0.725,0.175,0.725,0.152,0.726,0.129,0.748,0.125,0.772,0.125,0.795,0.125,0.819,0.125,0.842,0.125]],[[24],[0.866,0.725,0.875,0.743,0.875,0.766,0.875,0.789,0.875,0.813,0.875,0.836,0.875,0.86,0.863,0.875,0.84,0.875,0.816,0.875,0.793,0.875,0.77,0.875,0.746,0.875,0.725,0.869,0.725,0.846,0.725,0.822,0.725,0.799,0.725,0.775,0.725,0.752,0.726,0.729,0.748,0.725,0.772,0.725,0.795,0.725,0.819,0.725,0.842,0.725]]]};

  var root = document.querySelector('.pulli');
  var pad = document.getElementById('sheet-pad');
  var wrap = document.getElementById('sheet-wrap');
  var layer = document.getElementById('sheet-layer');
  var svg = document.getElementById('sheet');
  var gDots = document.getElementById('g-dots');
  var gLoops = document.getElementById('g-loops');
  var ink = document.getElementById('ink');
  var hint = document.getElementById('hint');
  var live = document.getElementById('live');
  var feedbackEl = document.getElementById('stroke-feedback');
  var toastEl = document.getElementById('error-toast');
  var crossMarkEl = document.getElementById('cross-mark');
  var note = document.getElementById('sheet-note');
  var undoBtn = document.getElementById('undo-btn');
  var soundBtn = document.getElementById('sound-btn');
  var saveBtn = document.getElementById('save-btn');
  var aboutBtn = document.getElementById('about-btn');
  var about = document.getElementById('about');
  var aboutCard = about ? about.querySelector('.about-card') : null;
  var aboutClose = document.getElementById('about-close');
  var clearBtn = document.getElementById('clear-btn');
  var shareBtn = document.getElementById('share-btn');
  var moreBtn = document.getElementById('more-btn');
  var morePanel = document.getElementById('more-panel');
  var exportPngBtn = null;
  var ghostToggle = null;
  var viewToggle = null;
  var replayPrevView = null;
  var droppedOnLoad = 0;
  var ctx = ink.getContext('2d');

  var lastCrossPoint = null;   // where the most recent crossing happened (cell units)
  var feedbackTimer = 0;       // removes the visible line after its timeout
  var feedbackFadeTimer = 0;   // starts the fade just before removal
  var errorVisible = false;    // a failure is pinned until dismissed / next stroke
  var crossMarkTimer = 0;      // removes the crossing ring after ~0.8s

  var reducedMq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var forcedMq = window.matchMedia ? window.matchMedia('(forced-colors: active)') : null;
  var reduced = !!(reducedMq && reducedMq.matches);

  /* ------------------------------------------------------------------ state */

  if (!storageAvailable()) storageBroken = true;

  var state = load() || {
    grid: 3,
    sheetsDone: 0,
    loops: [],                       // { cell, pts: [[x,y]…] normalised 0..1, dots: [i…] }
    stats: { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 },
    settings: { sound: true, ghosts: true, view: 'focus' },
    view: { scrollTop: 0, active: 0 },
    lastSeen: 0
  };

  sheetStamp = state.savedAt || 0;
  baselineLoops = state.loops.slice();

  // Layout is rebuilt on resize; nothing in `state` depends on it.
  var L = { w: 0, cols: 1, s: 0, g: 12, ox: 0, rows: 0, h: 0 };

  var stroke = null;               // { pts: [{x,y}…] normalised 0..1 }
  var inkColor = '#efe8d9';
  var inkRect = null;              // cached ink bounding rect, refreshed on down/scroll/resize
  var inkCss = 0;                  // current CSS size of #ink (larger than L.s in focus view)
  var activePointer = null;
  var busy = false;                // an animation owns the canvas
  var animGen = 0;
  var animFrame = 0;
  var saveWarned = false;
  var clearTimer = 0;
  var armed = false;
  var started = false;
  var baseTitle = document.title;
  var sharedMode = false;
  var localState = null;
  var replayActive = false;
  var replayGen = 0;

  /* Share (relabelled "Save a copy" in shared mode) is a sheet action: enable
     it exactly when the sheet has a loop. Shared mode uses the same rule — an
     empty read-only sheet has nothing to copy. Every path that changes
     state.loops calls this so the button can never be left stale. */
  function syncShareBtn() {
    if (!shareBtn) return;
    shareBtn.disabled = state.loops.length === 0;
  }

  /* -------------------------------------------------------------- insights */
  // Usage counts only: a bounded event name and a short bucket or count. No
  // stroke geometry, text, URL or identifier ever reaches track().
  var loopTailEmittedAt = -1;   // index of the last loop whose dots were sent
  var lastFailAt = 0;           // game:fail is capped at one per 3 seconds
  var sessionLoopsClosed = 0;   // loops closed during this page load
  var closeSent = false;        // game:close fires at most once per page load

  try { if (history && 'scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) { /* ignore */ }

  /* --------------------------------------------------------------- storage */

  function isFiniteNum(v) {
    return typeof v === 'number' && isFinite(v);
  }

  function isInt(v) {
    return isFiniteNum(v) && Math.floor(v) === v;
  }

  function coerceCount(v) {
    if (!isFiniteNum(v) || v < 0) return 0;
    return Math.floor(v);
  }

  function validLoop(loop, index, grid) {
    if (!grid) grid = 5;
    var pts;
    var dots;
    var i;
    var p;
    var d;
    var seen;
    if (!loop || typeof loop !== 'object') return null;
    if (!isInt(loop.cell) || loop.cell < 0) return null;
    if (!Array.isArray(loop.pts) || loop.pts.length < 3) return null;
    pts = [];
    for (i = 0; i < loop.pts.length; i++) {
      p = loop.pts[i];
      if (!Array.isArray(p) || p.length < 2) return null;
      if (!isFiniteNum(p[0]) || !isFiniteNum(p[1])) return null;
      if (p[0] < 0 || p[0] > 1 || p[1] < 0 || p[1] > 1) return null;
      pts.push([p[0], p[1]]);
    }
    if (!Array.isArray(loop.dots)) return null;
    dots = [];
    seen = {};
    for (i = 0; i < loop.dots.length; i++) {
      d = loop.dots[i];
      if (!isInt(d) || d < 0 || d >= grid * grid) return null;
      if (seen[d]) continue;
      seen[d] = true;
      dots.push(d);
    }
    if (!dots.length) return null;
    var fit = null;
    if (loop.fit !== undefined && loop.fit !== null) {
      if (isInt(loop.fit) && loop.fit >= 0 && loop.fit <= 100) fit = loop.fit;
    }
    // The cell is trusted as data (it records where the loop was placed), but
    // it must be a sane integer; rendering uses it directly.
    return { cell: loop.cell, pts: pts, dots: dots, fit: fit };
  }

  function storageAvailable() {
    // Probe both read and write: a browser may block either one, and the
    // boot note must say so instead of promising the sheet is kept.
    try {
      localStorage.getItem('__pulli_probe__');
      localStorage.setItem('__pulli_probe__', '1');
      localStorage.removeItem('__pulli_probe__');
      return true;
    } catch (e) { return false; }
  }

  function setAsideCorrupt(raw) {
    // Keep the unreadable original under a side key (only the first one)
    // so a later save of the fresh sheet cannot silently destroy it.
    try {
      if (!localStorage.getItem(CORRUPT_KEY)) localStorage.setItem(CORRUPT_KEY, raw);
    } catch (e) { storageBroken = true; }
    if (!storageBroken) loadMessage = CORRUPT_MSG;
  }

  function loopKey(loop) {
    // Local-only loop identity for merging: where it sits + its geometry.
    // Never shown to the user; no ids are stored or displayed.
    return (loop.cell || 0) + '|' + JSON.stringify(loop.pts) + '|' + JSON.stringify(loop.dots);
  }

  function keysOf(loops) {
    var m = {};
    (loops || []).forEach(function (l) { m[loopKey(l)] = true; });
    return m;
  }

  function loopsSig(loops) {
    return (loops || []).map(function (l) { return loopKey(l); }).join(';');
  }

  function readStoredSheet() {
    var raw;
    var data;
    var grid;
    var loops = [];
    var i;
    var lp;
    try { raw = localStorage.getItem(STORE_KEY); } catch (e) { storageBroken = true; return null; }
    if (!raw) return null;
    try { data = JSON.parse(raw); } catch (e) { return null; }
    if (!data || typeof data !== 'object' || !Array.isArray(data.loops)) return null;
    grid = (data.grid === 3 || data.grid === 4 || data.grid === 5) ? data.grid : 5;
    if (grid !== state.grid) return null;   // never merge a different grid's sheet
    for (i = 0; i < data.loops.length && loops.length < MAX_LOOPS; i++) {
      lp = validLoop(data.loops[i], i, grid);
      if (lp) loops.push(lp);
    }
    return { loops: loops, savedAt: coerceCount(data.savedAt) };
  }

  function mergeLoops(storedLoops) {
    // Two-tab merge (local only, no accounts/server/visible ids): union of
    // the stored loops and mine, stored order first, minus any loop that
    // was in the baseline (last loaded/saved loops) but is missing from
    // either side -- missing from a side is that side's intentional
    // reduction (undo / clear / archive), so the union must not resurrect
    // it. Same cell with different geometry keeps both loops; chosen loops
    // are re-cell'd to their union index (pts are cell-normalised, so the
    // shape and its dots are unchanged). My own objects are kept where a
    // stored loop matches mine, so in-flight fit bookkeeping survives.
    var mine = state.loops;
    var mineByKey = {};
    var mineKeys = keysOf(mine);
    var storedKeys = keysOf(storedLoops);
    var baseKeys = keysOf(baselineLoops);
    var removed = {};
    var chosen = [];
    var chosenKeys = {};
    var i;
    var key;
    var loop;
    function take(l) {
      var k = loopKey(l);
      if (chosenKeys[k] || removed[k] || chosen.length >= MAX_LOOPS) return;
      chosenKeys[k] = true;
      chosen.push(l);
    }
    for (i = 0; i < mine.length; i++) mineByKey[loopKey(mine[i])] = mine[i];
    for (key in baseKeys) { if (!mineKeys[key] || !storedKeys[key]) removed[key] = true; }
    for (i = 0; i < storedLoops.length; i++) {
      var sloop = storedLoops[i];
      loop = mineByKey[loopKey(sloop)] || sloop;
      if (loop !== sloop && loop.fit == null && sloop.fit != null) loop.fit = sloop.fit;
      take(loop);
    }
    for (i = 0; i < mine.length; i++) take(mine[i]);
    for (i = 0; i < chosen.length; i++) chosen[i].cell = i;
    return chosen;
  }

  function rerenderAfterMerge() {
    if (stroke || busy || replayActive) { sceneStale = true; return; }
    if (layout()) { renderScene(); placeInk(); renderGhost(); }
    updateAbout();
  }

  function load() {
    var raw;
    var data;
    var loops;
    var i;
    var loop;
    try {
      raw = localStorage.getItem(STORE_KEY);
    } catch (e) {
      storageBroken = true;
      return null;
    }
    if (!raw) return null;
    try {
      data = JSON.parse(raw);
    } catch (e) {
      setAsideCorrupt(raw);
      return null;
    }
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Array.isArray(data.loops)) {
      // Shape-invalid sheet (e.g. {"loops":"x"}): set the raw value aside
      // before any later save overwrites it, then start fresh.
      setAsideCorrupt(raw);
      return null;
    }
    try {
      var grid = (data.grid === 3 || data.grid === 4 || data.grid === 5) ? data.grid : 5;
      loops = [];
      droppedOnLoad = 0;
      for (i = 0; i < data.loops.length && loops.length < MAX_LOOPS; i++) {
        loop = validLoop(data.loops[i], i, grid);
        if (loop) loops.push(loop);
        else droppedOnLoad += 1;
      }
      data = {
        grid: grid,
        savedAt: coerceCount(data.savedAt),
        sheetsDone: coerceCount(data.sheetsDone),
        loops: loops,
        stats: {
          streak: coerceCount(data.stats && data.stats.streak),
          best: coerceCount(data.stats && data.stats.best),
          fits: (function () {
            var arr = data.stats && Array.isArray(data.stats.fits) ? data.stats.fits : [];
            var out = [];
            for (var i = 0; i < arr.length && out.length < 20; i++) {
              var v = arr[i];
              if (typeof v === 'number' && isFinite(v)) {
                v = Math.round(v);
                if (v >= 0 && v <= 100) out.push(v);
              }
            }
            return out;
          })()
        },
        settings: {
          sound: !(data.settings && data.settings.sound === false),
          ghosts: !(data.settings && data.settings.ghosts === false),
          view: (data.settings && data.settings.view === 'sheet') ? 'sheet' : 'focus'
        },
        view: {
          scrollTop: coerceCount(data.view && data.view.scrollTop),
          active: coerceCount(data.view && data.view.active)
        },
        lastSeen: coerceCount(data.lastSeen)
      };
      if (data.stats.best < data.stats.streak) data.stats.best = data.stats.streak;
      data.stats.fits = data.stats.fits || [];
      data.stats.avgFit = data.stats.fits.length ? Math.round(data.stats.fits.reduce(function (a, b) { return a + b; }, 0) / data.stats.fits.length) : null;
      data.stats.fitCount = data.stats.fits.length;
      return data;
    } catch (e) {
      return null;
    }
  }

  function save() {
    if (sharedMode) return false;
    var sigBefore = loopsSig(state.loops);
    if (!storageBroken) {
      // Re-read storage first: merge a stored sheet only when it is newer
      // than our last load/save/sync (its savedAt vs sheetStamp), so a loop
      // added by another tab is never overwritten. Our own reduction since
      // the baseline (undo/clear/archive: baseline loops missing locally)
      // is marked by mergeLoops dropping those keys from the union, and an
      // older stored copy never merges at all -- undone loops stay undone.
      var stored = readStoredSheet();
      if (stored && stored.savedAt > sheetStamp) {
        state.loops = mergeLoops(stored.loops);
      }
    }
    state.savedAt = Date.now();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
      sheetStamp = state.savedAt;
      baselineLoops = state.loops.slice();
      if (loopsSig(state.loops) !== sigBefore) rerenderAfterMerge();
      return true;
    } catch (e) {
      /* storage full or blocked — the sheet lasts this visit */
      storageBroken = true;
      if (!saveWarned) {
        saveWarned = true;
        note.textContent = REFUSED_MSG;
        announce(REFUSED_MSG);
      }
      return false;
    }
  }

  function track(event, value) {
    try { if (window.insights) window.insights(event, value); } catch (e) { /* silent */ }
  }

  // The four new counters use the same bounded contract: no id, no geometry.
  // The value charset has no '+', so a capped ordinal ends in 'p' (plus):
  // 0-8 stay decimal, 9 and above collapse to 9p.
  function capOrdinal(n) {
    return n >= 9 ? '9p' : String(Math.max(0, n));
  }
  function sheetOrdinal() {
    return capOrdinal((state.sheetsDone || 0) + 1);
  }

  // game:loop budget: loops 1-10 are sent one by one, then only every tenth
  // (20, 30, …). The final loop is sent when a sheet is archived, so a 96-loop
  // sheet spends ~20 of the 60 explicit events rather than 96.
  function trackLoop(index, dots) {
    if (index <= 10 || index % 10 === 0) {
      track('game:loop', dots);
      loopTailEmittedAt = index;
    }
  }

  // The "where does it go wrong" signal: a fixed reason word, at most one
  // every three seconds, so a single bad stroke cannot flood the counter.
  function fail(reason) {
    var now = Date.now();
    if (now - lastFailAt < 3000) return;
    lastFailAt = now;
    track('game:fail', reason);
  }
  /* ---------------------------------------------------------------- layout */

  function cellX(c) { return L.ox + (c % L.cols) * (L.s + L.g); }
  function cellY(c) { return L.g + Math.floor(c / L.cols) * (L.s + L.g); }

  function dotXY(i) {
    return {
      x: DOT_MIN + (i % DOTS) * (DOT_SPAN / (DOTS - 1)),
      y: DOT_MIN + Math.floor(i / DOTS) * (DOT_SPAN / (DOTS - 1))
    };
  }

  function refreshInkRect() {
    inkRect = ink.getBoundingClientRect();
  }

  function ensureInkRect() {
    if (!inkRect) inkRect = ink.getBoundingClientRect();
    return inkRect;
  }

  function refreshInkColor() {
    // --ink may be a system colour keyword (CanvasText) in forced-colors
    // mode; canvas accepts it directly as a strokeStyle, so pass it through.
    inkColor = (getComputedStyle(root).getPropertyValue('--ink') || '#efe8d9').trim() || '#efe8d9';
  }

  function layout() {
    var cs = getComputedStyle(pad);
    var w = pad.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    var cap;
    var s1;
    var s2;
    var s3;
    var cols;
    var s;
    if (!w || w < 120) return false;

    L.g = w < 520 ? 8 : 12;
    // Cell size never shrinks as the viewport widens and never overflows the
    // pad. One column below ~592px content, two up to ~900px, three above
    // ~900px. Cap 292px keeps 3-up viable at ~900px content (3*292 + 2*12 =
    // 900) and makes the 1->2 and 2->3 transitions monotonic (flat at the cap).
    cap = 292;
    s1 = Math.min(cap, Math.floor(w));
    s2 = Math.min(cap, Math.floor((w - L.g) / 2));
    s3 = Math.min(cap, Math.floor((w - L.g * 2) / 3));
    cols = 1;
    s = s1;
    if (s2 >= s) { cols = 2; s = s2; }
    if (s3 >= s) { cols = 3; s = s3; }
    L.cols = cols;
    L.s = s;
    L.w = w;
    L.ox = Math.round((w - (L.cols * L.s + L.g * (L.cols - 1))) / 2);

    var active = state.loops.length;
    L.rows = Math.max(2, Math.floor(active / L.cols) + 1);
    L.h = L.g * 2 + L.rows * L.s + (L.rows - 1) * L.g;

    svg.setAttribute('viewBox', '0 0 ' + L.w + ' ' + L.h);
    layer.style.width = L.w + 'px';
    refreshInkColor();
    refreshInkRect();
    return true;
  }

  /* --------------------------------------------------------------- drawing */

  function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
  function round(n) { return Math.round(n * 100) / 100; }

  /* One smooth path: quadratics between midpoints, which keeps a shaky hand
     from turning into a saw blade. */
  function pathData(pts, closed) {
    if (pts.length < 2) return '';
    var start = closed ? mid(pts[pts.length - 1], pts[0]) : pts[0];
    var d = 'M' + round(start.x) + ' ' + round(start.y);
    for (var i = 0; i < pts.length - 1; i++) {
      var m = mid(pts[i], pts[i + 1]);
      d += 'Q' + round(pts[i].x) + ' ' + round(pts[i].y) + ' ' + round(m.x) + ' ' + round(m.y);
    }
    var last = pts[pts.length - 1];
    d += closed
      ? 'Q' + round(last.x) + ' ' + round(last.y) + ' ' + round(start.x) + ' ' + round(start.y) + 'Z'
      : 'L' + round(last.x) + ' ' + round(last.y);
    return d;
  }

  function el(name, attrs) {
    var node = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (var k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  }

  function ensureGhostLayer() {
    if (gGhost) return gGhost;
    if (!svg) return null;
    gGhost = svg.querySelector('#g-ghost');
    if (!gGhost) {
      gGhost = el('g', { id: 'g-ghost' });
      if (gLoops && gLoops.parentNode === svg) svg.insertBefore(gGhost, gLoops);
      else svg.appendChild(gGhost);
    }
    return gGhost;
  }

  function motifsForGrid(grid) {
    var g = grid || state.grid || DOTS || 5;
    return MOTIFS_BY_GRID[g] || null;
  }
  function motifForCell(cell) {
    var set = motifsForGrid(state.grid);
    if (!set || !set.length) return null;
    var m = set[cell % set.length];
    if (!m || !m[0] || !m[1]) return null;
    var pts = [];
    for (var i = 0; i < m[1].length; i += 2) pts.push([m[1][i], m[1][i + 1]]);
    return { dots: m[0].slice(), pts: pts };
  }

  function clearGhost() {
    var g = ensureGhostLayer();
    if (g) g.textContent = '';
  }

  // The guide stays on the cell for the whole stroke. Only its emphasis drops
  // while the finger is down; the node is never removed or hidden mid-stroke.
  function setGhostDrawing(drawing) {
    var g = ensureGhostLayer();
    var nodes;
    var i;
    if (!g) return;
    nodes = g.querySelectorAll('.ghost');
    for (i = 0; i < nodes.length; i++) {
      if (drawing) nodes[i].classList.add('ghost--drawing');
      else nodes[i].classList.remove('ghost--drawing');
    }
  }

  function renderGhost() {
    var g;
    var cell;
    var m;
    var pts;
    var dotColor;
    g = ensureGhostLayer();
    if (!g) return;
    if (stroke || busy) {
      // A stroke (or its end animation) owns the cell: keep the existing guide
      // in place and quiet instead of clearing it. finishAnim() restores it.
      setGhostDrawing(true);
      return;
    }
    g.textContent = '';
    if (sharedMode) return;
    if (!state.settings || state.settings.ghosts === false) return;
    cell = state.loops.length;
    if (cell >= MAX_LOOPS) return;
    m = motifForCell(cell);
    if (!m || !m.pts || m.pts.length < 2) return;
    try {
      dotColor = (getComputedStyle(root).getPropertyValue('--dot') || '#b9ad96').trim();
      pts = m.pts.map(function (p) {
        return { x: cellX(cell) + p[0] * L.s, y: cellY(cell) + p[1] * L.s };
      });
      g.appendChild(el('path', {
        'class': 'ghost',
        'd': pathData(pts, true),
        'fill': 'none',
        'stroke': dotColor,
        'stroke-width': '1.4',
        'stroke-dasharray': '3 7',
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'opacity': '1'
      }));
    } catch (e) {
      // Degrade cleanly: no ghost is better than a broken sheet.
      g.textContent = '';
    }
  }

  /* The newest committed loop stays as a faint echo inside the active card in
     focus view; the real path lives in its own cell and is shown in sheet view. */
  function updateRecentEcho() {
    if (!gLoops) return;
    var recent = gLoops.querySelector('.loop--recent');
    if (!recent) return;
    recent.removeAttribute('transform');
    if (currentView() !== 'focus') return;
    var loop = state.loops[state.loops.length - 1];
    if (!loop) return;
    var active = state.loops.length;
    recent.setAttribute('transform', 'translate(' + round(cellX(active) - cellX(loop.cell)) + ' ' + round(cellY(active) - cellY(loop.cell)) + ')');
  }

  function loopNode(loop) {
    var pts = loop.pts.map(function (p) {
      return { x: cellX(loop.cell) + p[0] * L.s, y: cellY(loop.cell) + p[1] * L.s };
    });
    return el('path', { class: 'loop', d: pathData(pts, true) });
  }

  var dotNodes = {};
  var ringNodes = {};
  var gGhost = null;

  function dotKey(cell, dot) { return cell + ':' + dot; }

  function renderScene() {
    var active = state.loops.length;
    var open = active < MAX_LOOPS;
    // Focus view shows one cell, so render one cell. Sheet view still builds
    // the full grid. Loops stay in the DOM in both views (there are few).
    var focus = currentView() === 'focus';
    var first = focus ? active : 0;
    var last = focus ? Math.min(active + 1, L.rows * L.cols) : L.rows * L.cols;
    var frag = document.createDocumentFragment();
    var loops = document.createDocumentFragment();
    var r = Math.max(1.6, L.s * 0.019);
    var c;
    var i;
    var p;
    var dot;
    var ring;
    var key;

    dotNodes = {};
    ringNodes = {};

    for (c = first; c < last; c++) {
      ring = el('rect', {
        class: 'cell-ring' + (c === active && open ? ' live' : ''),
        x: round(cellX(c) + L.s * 0.06),
        y: round(cellY(c) + L.s * 0.06),
        width: round(L.s * 0.88),
        height: round(L.s * 0.88),
        rx: round(L.s * 0.08)
      });
      ringNodes[c] = ring;
      frag.appendChild(ring);
      for (i = 0; i < DOTS * DOTS; i++) {
        p = dotXY(i);
        key = dotKey(c, i);
        dot = el('circle', {
          class: 'dot' + (c === active && open ? ' live' : ''),
          'data-cell': c,
          'data-dot': i,
          cx: round(cellX(c) + p.x * L.s),
          cy: round(cellY(c) + p.y * L.s),
          r: round(r)
        });
        dotNodes[key] = dot;
        frag.appendChild(dot);
      }
    }

    state.loops.forEach(function (loop) {
      loops.appendChild(loopNode(loop));
      loop.dots.forEach(function (di) {
        var node = dotNodes[dotKey(loop.cell, di)];
        if (node) node.classList.add('inked');
      });
    });

    gDots.textContent = '';
    gDots.appendChild(frag);
    gLoops.textContent = '';
    gLoops.appendChild(loops);

    if (!saveWarned) refreshNote();
    root.dataset.density = active >= 18 ? '2' : active >= 6 ? '1' : '0';
    undoBtn.disabled = sharedMode ? true : (active === 0);
    saveBtn.disabled = active === 0;
    syncShareBtn();
  }

  function inkDpr() { return Math.min(window.devicePixelRatio || 1, 2.5); }

  /* Size the bitmap to the box the canvas is actually displayed in. Focus
     view enlarges the card beyond L.s, so a bitmap sized to L.s gets scaled on
     screen and the ink goes soft. One context unit stays one CSS pixel. */
  function sizeInk(cssSize) {
    var dpr = inkDpr();
    var bitmap = Math.max(1, Math.round(cssSize * dpr));
    inkCss = cssSize;
    if (ink.width !== bitmap) ink.width = bitmap;
    if (ink.height !== bitmap) ink.height = bitmap;
    ink.style.width = cssSize + 'px';
    ink.style.height = cssSize + 'px';
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ink.width, ink.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = inkColor;
  }

  function placeInk() {
    var active = state.loops.length;
    sizeInk(L.s);
    ink.style.left = cellX(active) + 'px';
    ink.style.top = cellY(active) + 'px';
    ink.hidden = sharedMode || active >= MAX_LOOPS;
    inkRect = null;
    applyFocusLayout();
  }

  function toPx(p) {
    return { x: p.x * inkCss, y: p.y * inkCss };
  }

  function paintStroke(pts, tail, guide) {
    var list;
    var i;
    var m;
    var last;
    var first;
    var gap;
    ctx.clearRect(0, 0, inkCss, inkCss);
    if (!pts || !pts.length) return;
    list = tail == null ? pts : pts.slice(0, tail);
    if (!list.length) return;
    ctx.save();
    if (list.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(list[0].x * inkCss, list[0].y * inkCss);
      for (i = 0; i < list.length - 1; i++) {
        m = mid(toPx(list[i]), toPx(list[i + 1]));
        ctx.quadraticCurveTo(list[i].x * inkCss, list[i].y * inkCss, m.x, m.y);
      }
      last = list[list.length - 1];
      ctx.lineTo(last.x * inkCss, last.y * inkCss);
      ctx.stroke();
    } else {
      last = list[0];
    }

    if (guide) {
      first = list[0];
      // A small ring marks where the loop must return.
      ctx.beginPath();
      ctx.arc(first.x * inkCss, first.y * inkCss, Math.max(4, inkCss * 0.022), 0, Math.PI * 2);
      ctx.strokeStyle = inkColor;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 1.2;
      ctx.setLineDash([]);
      ctx.stroke();

      if (list.length >= 2) {
        gap = Math.hypot(last.x - first.x, last.y - first.y);
        if (gap <= closeRadiusN()) {
          // While the hand is inside the closing radius, show the chord home.
          ctx.beginPath();
          ctx.moveTo(last.x * inkCss, last.y * inkCss);
          ctx.lineTo(first.x * inkCss, first.y * inkCss);
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.globalAlpha = 0.28;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
  /* -------------------------------------------------------------- geometry */

  function cross(o, a, b) {
    return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  }

  function sign(v) {
    if (v > GEOM_EPS) return 1;
    if (v < -GEOM_EPS) return -1;
    return 0;
  }

  function onSeg(a, b, c) {
    // c is collinear with a-b: it counts when it lies on the segment (with tolerance).
    return c.x >= Math.min(a.x, b.x) - GEOM_EPS && c.x <= Math.max(a.x, b.x) + GEOM_EPS &&
           c.y >= Math.min(a.y, b.y) - GEOM_EPS && c.y <= Math.max(a.y, b.y) + GEOM_EPS;
  }

  function samePt(p, q) {
    return Math.abs(p.x - q.x) <= GEOM_EPS && Math.abs(p.y - q.y) <= GEOM_EPS;
  }

  function isShared(p, shared) {
    var i;
    if (!shared) return false;
    for (i = 0; i < shared.length; i++) {
      if (samePt(p, shared[i])) return true;
    }
    return false;
  }

  function overlapLen(a, b, c, d) {
    // Shared stretch of two collinear segments; 0 when they only touch.
    var len = Math.hypot(b.x - a.x, b.y - a.y);
    var t0;
    var t1;
    var lo;
    var hi;
    if (len <= GEOM_EPS) return 0;
    t0 = ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / len;
    t1 = ((d.x - a.x) * (b.x - a.x) + (d.y - a.y) * (b.y - a.y)) / len;
    lo = Math.max(0, Math.min(t0, t1));
    hi = Math.min(len, Math.max(t0, t1));
    return Math.max(0, hi - lo);
  }

  function closedPerimeter(pts) {
    var total = 0;
    var i;
    for (i = 0; i + 1 < pts.length; i++) {
      total += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    }
    if (pts.length > 1) {
      total += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
    }
    return total;
  }

  /* Closing rule: a stroke legitimately ends where it began, so contact at the
     shared endpoints (pts[0] the start, pts[n-1] the lift point) is the act of
     closing, not a retrace. Only on the closing segment do we forgive such a
     touch and require a collinear overlap longer than 2% of the loop perimeter
     before calling it a retrace; a proper crossing or a real retrace anywhere
     on the stroke is still detected. */
  function segmentsCross(a, b, c, d, shared, minOverlap) {
    var o1 = sign(cross(a, b, c));
    var o2 = sign(cross(a, b, d));
    var o3 = sign(cross(c, d, a));
    var o4 = sign(cross(c, d, b));
    if (o1 !== 0 && o2 !== 0 && o3 !== 0 && o4 !== 0) {
      return (o1 !== o2) && (o3 !== o4);
    }
    // Fully collinear: shared length is a retrace. On the closing segment a
    // graze by a shared endpoint is forgiven unless it runs on for real.
    if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
      return shared ? overlapLen(a, b, c, d) > minOverlap : true;
    }
    // Endpoint touching still counts as a crossing, except at a shared end.
    if (o1 === 0 && onSeg(a, b, c) && !isShared(c, shared)) return true;
    if (o2 === 0 && onSeg(a, b, d) && !isShared(d, shared)) return true;
    if (o3 === 0 && onSeg(c, d, a) && !isShared(a, shared)) return true;
    if (o4 === 0 && onSeg(c, d, b) && !isShared(b, shared)) return true;
    return false;
  }

  // Where two segments meet, for the short-lived ring on a crossing. For
  // collinear overlaps there is no single point, so use the middle of the
  // four ends; that still lands on the retraced stretch.
  function intersectionPoint(a, b, c, d) {
    var rx = b.x - a.x;
    var ry = b.y - a.y;
    var sx = d.x - c.x;
    var sy = d.y - c.y;
    var den = rx * sy - ry * sx;
    var t;
    if (Math.abs(den) < 1e-9) {
      return { x: (a.x + b.x + c.x + d.x) / 4, y: (a.y + b.y + c.y + d.y) / 4 };
    }
    t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / den;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    return { x: a.x + t * rx, y: a.y + t * ry };
  }

  function crossesEarlier(pts, upto, forgive) {
    var a = pts[upto - 1];
    var b = pts[upto];
    var ignore = typeof forgive === 'number' ? forgive : 0;
    // Final segment landing on pts[0] is a close, not a retrace.
    var shared = (upto === pts.length - 1 && samePt(b, pts[0])) ? [pts[0]] : null;
    var minOverlap = shared ? 0.02 * closedPerimeter(pts) : 0;
    var minX = a.x < b.x ? a.x : b.x;
    var maxX = a.x > b.x ? a.x : b.x;
    var minY = a.y < b.y ? a.y : b.y;
    var maxY = a.y > b.y ? a.y : b.y;
    var j;
    var c;
    var d;
    // Skip the most recent `ignore` segments as well as the segment adjacent
    // to the pen tip (j = upto-2). Nothing else about the test is weakened.
    for (j = 0; j <= upto - 3 - ignore; j++) {
      c = pts[j];
      d = pts[j + 1];
      if ((c.x < minX && d.x < minX) || (c.x > maxX && d.x > maxX) ||
          (c.y < minY && d.y < minY) || (c.y > maxY && d.y > maxY)) continue;
      if (segmentsCross(a, b, c, d, shared, minOverlap)) {
        lastCrossPoint = intersectionPoint(a, b, c, d);
        return true;
      }
    }
    return false;
  }

  function closingCrosses(pts) {
    var a = pts[pts.length - 1];
    var b = pts[0];
    // The closing chord joins the lift point to the start; contact at either
    // shared end is the close itself.
    var shared = [pts[0], pts[pts.length - 1]];
    var minOverlap = 0.02 * closedPerimeter(pts);
    var minX = a.x < b.x ? a.x : b.x;
    var maxX = a.x > b.x ? a.x : b.x;
    var minY = a.y < b.y ? a.y : b.y;
    var maxY = a.y > b.y ? a.y : b.y;
    var j;
    var c;
    var d;
    for (j = 1; j <= pts.length - 3; j++) {
      c = pts[j];
      d = pts[j + 1];
      if ((c.x < minX && d.x < minX) || (c.x > maxX && d.x > maxX) ||
          (c.y < minY && d.y < minY) || (c.y > maxY && d.y > maxY)) continue;
      if (segmentsCross(a, b, c, d, shared, minOverlap)) {
        lastCrossPoint = intersectionPoint(a, b, c, d);
        return true;
      }
    }
    return false;
  }

  function flattenQuad(a, c, b, step, out) {
    // Sample quadratic a -> c(control) -> b, excluding a (already present) and
    // including b, at roughly `step` cell units between points.
    var dx = a.x - 2 * c.x + b.x;
    var dy = a.y - 2 * c.y + b.y;
    var approx = Math.sqrt(dx * dx + dy * dy);
    var steps = Math.max(2, Math.ceil(approx / step));
    var i;
    var t;
    var mt;
    for (i = 1; i <= steps; i++) {
      t = i / steps;
      mt = 1 - t;
      out.push({
        x: mt * mt * a.x + 2 * mt * t * c.x + t * t * b.x,
        y: mt * mt * a.y + 2 * mt * t * c.y + t * t * b.y
      });
    }
  }

  function renderedPolyline(pts, closed) {
    // The committed path is quadratic-through-midpoints (see pathData). We test
    // this flattened polyline — not the raw input points — so area and dot
    // containment match what the eye sees and what the saved SVG contains.
    var out = [];
    var step = 2 / Math.max(L.s, 120); // ~2px in cell-normalised units
    var start;
    var i;
    var last;
    if (pts.length < 2) return pts.slice();
    start = closed ? mid(pts[pts.length - 1], pts[0]) : pts[0];
    out.push({ x: start.x, y: start.y });
    for (i = 0; i < pts.length - 1; i++) {
      flattenQuad(out[out.length - 1], pts[i], mid(pts[i], pts[i + 1]), step, out);
    }
    last = pts[pts.length - 1];
    if (closed) {
      flattenQuad(out[out.length - 1], last, start, step, out);
      if (out.length > 1) out.pop(); // start is already the first point
    } else {
      out.push({ x: last.x, y: last.y });
    }
    return out;
  }

  function polygonArea(pts) {
    var area = 0;
    var i;
    var j;
    for (i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      area += pts[j].x * pts[i].y - pts[i].x * pts[j].y;
    }
    return Math.abs(area / 2);
  }

  function insidePolygon(pts, p) {
    var inside = false;
    var i;
    var j;
    var yi;
    var yj;
    var x;
    for (i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      yi = pts[i].y;
      yj = pts[j].y;
      if ((yi > p.y) !== (yj > p.y)) {
        x = (pts[j].x - pts[i].x) * (p.y - yi) / (yj - yi) + pts[i].x;
        if (p.x < x) inside = !inside;
      }
    }
    return inside;
  }

  function dotsInside(pts) {
    var out = [];
    var i;
    var d;
    for (i = 0; i < DOTS * DOTS; i++) {
      d = dotXY(i);
      if (insidePolygon(pts, d)) out.push(i);
    }
    return out;
  }

  function clearPreview() {
    var old = gDots.querySelectorAll('.dot.preview');
    var i;
    for (i = 0; i < old.length; i++) old[i].classList.remove('preview');
  }

  function updatePreview() {
    var cell;
    var i;
    var d;
    var elDot;
    var count = 0;
    if (!stroke || stroke.pts.length < 8) return;
    // Throttle to every 3rd recorded point; reuse the raw painted point set
    // as the tentative polygon (cheap, and good enough for a hint).
    if (stroke.pts.length % 3 !== 0) return;
    clearPreview();
    cell = state.loops.length;
    for (i = 0; i < DOTS * DOTS; i++) {
      d = dotXY(i);
      if (insidePolygon(stroke.pts, d)) {
        count += 1;
        elDot = dotNodes[dotKey(cell, i)];
        if (elDot) elDot.classList.add('preview');
      }
    }
    setProgressTitle(count);
  }
  /* ----------------------------------------------------------------- sound */

  var audio = null;
  var PENTA = [0, 2, 4, 7, 9];

  function ensureAudio() {
    if (audio || !state.settings.sound) return audio;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (AC) audio = new AC();
    } catch (e) { audio = null; }
    return audio;
  }

  function tone(freq, dur, type, gain, glideTo) {
    if (!state.settings.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    if (ac.state === 'suspended') ac.resume();
    var osc = ac.createOscillator();
    var g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, ac.currentTime);
    if (glideTo) osc.frequency.exponentialRampToValueAtTime(glideTo, ac.currentTime + dur);
    g.gain.setValueAtTime(0.0001, ac.currentTime);
    g.gain.exponentialRampToValueAtTime(gain || 0.07, ac.currentTime + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
    osc.connect(g).connect(ac.destination);
    osc.start();
    osc.stop(ac.currentTime + dur + 0.02);
  }

  function noteFor(n) {
    var step = PENTA[n % PENTA.length] + 12 * Math.floor(n / PENTA.length);
    if (step > 18) {
      // Past the first octave and a half the reward settles into a slow
      // repeating cycle instead of climbing forever or going flat.
      step = 12 + PENTA[n % PENTA.length];
    }
    return 261.63 * Math.pow(2, step / 12);
  }

  /* ------------------------------------------------------------- the stroke */

  function clamp(v, lo, hi) {
    if (v < lo) return lo;
    if (v > hi) return hi;
    return v;
  }

  function closeRadiusN() {
    // One forgiving closing distance: ~0.13 of the cell, clamped to [22, 40]px.
    // Used for the gap test, the preview cue and the commit decision.
    var s = Math.max(L.s, 1);
    return clamp(0.13, 22 / s, 40 / s);
  }

  function cellPoint(e) {
    var r = ensureInkRect();
    var w = r.width || L.s;
    var h = r.height || L.s;
    return { x: (e.clientX - r.left) / w, y: (e.clientY - r.top) / h };
  }

  function releaseCapture(e) {
    try {
      if (ink.releasePointerCapture) ink.releasePointerCapture(e.pointerId);
    } catch (err) {
      /* capture may already be gone */
    }
  }

  function bumpAnim() {
    animGen += 1;
    if (animFrame) {
      cancelAnimationFrame(animFrame);
      animFrame = 0;
    }
    return animGen;
  }

  function onDown(e) {
    if (replayActive || sharedMode || busy || stroke || state.loops.length >= MAX_LOOPS) return;
    if (!e.isPrimary) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    bumpAnim();
    ensureAudio();
    refreshInkRect();
    setGhostDrawing(true);
    clearFeedback();
    hideCrossMark();
    lastCrossPoint = null;
    if (sceneStale) {
      sceneStale = false;
      if (layout()) { renderScene(); placeInk(); }
      renderGhost();
    }
    stroke = { pts: [cellPoint(e)], sampled: 0 };
    activePointer = e.pointerId;
    try { ink.setPointerCapture(e.pointerId); } catch (err) { /* pointer capture is best-effort */ }
    paintStroke(stroke.pts, null, true);
    setProgressTitle(0);
    if (!started) {
      started = true;
      track('game:start', String(state.grid));
      track('game:sheet', 's' + sheetOrdinal() + ':g' + state.grid);
      track('game:progress', 'mstart:s' + sheetOrdinal());
    }
    e.preventDefault();
  }

  function onMove(e) {
    var p;
    var last;
    var dx;
    var dy;
    var minD;
    if (!stroke || e.pointerId !== activePointer) return;
    p = cellPoint(e);
    last = stroke.pts[stroke.pts.length - 1];
    dx = (p.x - last.x) * L.s;
    dy = (p.y - last.y) * L.s;
    minD = SAMPLE;
    if (stroke.pts.length > 400) minD = SAMPLE * 3;
    else if (stroke.pts.length > 200) minD = SAMPLE * 2;
    if (dx * dx + dy * dy < minD * minD) return;
    if (p.x < 0 || p.y < 0 || p.x > 1 || p.y > 1) { fail('offcell'); return; }   // off the cell
    stroke.pts.push(p);
    if (crossesEarlier(stroke.pts, stroke.pts.length - 1, FORGIVE_TAIL)) { retract(); return; }
    paintStroke(stroke.pts, null, true);
    updatePreview();
    stroke.sampled++;
    if (stroke.sampled % 3 === 0) updateLiveMetrics();
  }

  function onUp(e) {
    var pts;
    var first;
    var last;
    var clamped;
    var dx;
    var dy;
    var minD;
    var closeR;
    var gap;
    var rendered;
    var dots;
    if (!stroke || e.pointerId !== activePointer || busy) return;
    releaseCapture(e);
    pts = stroke.pts;
    if (pts.length < MIN_POINTS) { fail('short'); abandon(pts, 'Too short.', 'Too short — make the loop bigger'); return; }

    first = pts[0];
    last = cellPoint(e);
    clamped = { x: clamp(last.x, 0, 1), y: clamp(last.y, 0, 1) };
    dx = (clamped.x - pts[pts.length - 1].x) * L.s;
    dy = (clamped.y - pts[pts.length - 1].y) * L.s;
    minD = 0.5;
    if (dx * dx + dy * dy >= minD * minD) {
      pts.push(clamped);
      if (crossesEarlier(pts, pts.length - 1, FORGIVE_TAIL)) { retract(); return; }
    }

    closeR = closeRadiusN();
    gap = Math.hypot(clamped.x - first.x, clamped.y - first.y);

    // Lifting near the start closes the loop; lifting just short of it is
    // forgiven, because a hand is not a plotter.
    if (gap > closeR) { fail('notclosed'); abandon(pts, 'It did not close at the start.', "Didn't close where you started"); return; }
    if (closingCrosses(pts)) { retract(); return; }

    // The closing chord is part of the shape we judge, so test the rendered
    // closed polyline (not the raw stroke) for size and dot containment.
    rendered = renderedPolyline(pts, true);
    if (polygonArea(rendered) < 0.07 * 0.07) { fail('short'); abandon(pts, 'Too small to hold a dot.', 'Too small — make the loop bigger'); return; }

    dots = dotsInside(rendered);
    if (!dots.length) {
      fail('nodot');
      tone(196, 0.12, 'triangle', 0.04);
      abandon(pts, 'That loop did not hold a dot.', 'Hold a dot inside the loop');
      return;
    }

    // When the guide is on it is the target, not decoration: the loop must
    // follow it. Below the bar, the loop is refused with the numbers that
    // already showed during the stroke. With guides off any valid loop
    // commits (free drawing stays intact).
    if (state.settings && state.settings.ghosts !== false) {
      var mm = motifForCell(state.loops.length);
      if (mm && mm.pts && mm.pts.length >= 2) {
        var cl = computeFit(pts, mm.pts);
        var cv = computeCoverage(pts, mm.pts);
        if (cl != null && (cl < 60 || cv < 90)) {
          fail('far');
          abandon(pts, 'Not close to the guide.',
            'Not close to the guide \u2014 closeness ' + cl + '%, coverage ' + cv + '%. Need 90% coverage and 60% closeness.');
          return;
        }
      }
    }
    commit(pts, dots);
  }

  function onCancel(e) {
    if (!stroke || e.pointerId !== activePointer) return;
    releaseCapture(e);
    abandon(stroke.pts, 'The stroke was let go.');
  }
  function finishAnim(gen) {
    if (gen !== animGen) return false;
    animFrame = 0;
    busy = false;
    ctx.clearRect(0, 0, inkCss, inkCss);
    // The failed stroke is over: bring the same guide back to idle opacity
    // instead of swapping its node at the end of the fade.
    var g = ensureGhostLayer();
    if (g && g.querySelector('.ghost')) setGhostDrawing(false);
    else renderGhost();
    return true;
  }

  function abandon(pts, reason, visible) {
    var start;
    var dur = 240;
    var gen;
    stroke = null;
    activePointer = null;
    clearPreview();
    restoreTitle();
    if (reason) announce(reason);
    if (visible) showError(visible);
    else clearFeedback();
    if (reduced) {
      bumpAnim();
      busy = false;
      ctx.clearRect(0, 0, inkCss, inkCss);
      renderGhost();
      return;
    }
    gen = bumpAnim();
    busy = true;
    start = performance.now();
    (function step(now) {
      var t;
      if (gen !== animGen) return;
      t = Math.min(1, (now - start) / dur);
      ctx.globalAlpha = 1 - t;
      paintStroke(pts, null, false);
      ctx.globalAlpha = 1;
      if (t < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        finishAnim(gen);
      }
    })(start);
  }

  function retract() {
    var pts;
    var n;
    var start;
    var dur = 280;
    var gen;
    if (!stroke) return;
    fail('crossed');
    pts = stroke.pts;
    n = pts.length;
    stroke = null;
    activePointer = null;
    clearPreview();
    restoreTitle();
    gen = bumpAnim();
    busy = true;
    tone(224, 0.22, 'triangle', 0.05, 112);

    // A crossing ends the clean run, not the sheet.
    state.stats.streak = 0;
    save();
    updateAbout();
    announce('The line crossed itself. Draw it again.');
    // Say it where a sighted player can see it, and pin the exact spot.
    showError(CROSS_MSG);
    showCrossMark(lastCrossPoint);

    if (reduced) {
      finishAnim(gen);
      return;
    }
    start = performance.now();
    (function step(now) {
      var t;
      if (gen !== animGen) return;
      t = Math.min(1, (now - start) / dur);
      paintStroke(pts, Math.max(0, Math.round(n * (1 - t))));
      if (t < 1) {
        animFrame = requestAnimationFrame(step);
      } else {
        finishAnim(gen);
      }
    })(start);
  }
  function currentView() {
    return (state && state.settings && state.settings.view === 'sheet') ? 'sheet' : 'focus';
  }
  function applyViewAttr() {
    root.dataset.view = currentView();
  }
  function updateViewToggle() {
    if (!viewToggle) return;
    var focus = currentView() === 'focus';
    viewToggle.textContent = focus ? 'Show the sheet' : 'Back to one card';
    viewToggle.setAttribute('aria-pressed', String(focus));
  }
  function applyFocusLayout() {
    var focus = currentView() === 'focus';
    if (!focus) {
      layer.style.width = '';
      layer.style.height = '';
      svg.style.width = '';
      svg.style.height = '';
      svg.setAttributeNS(null, 'viewBox', '0 0 ' + L.w + ' ' + L.h);
      var a0 = state.loops.length;
      sizeInk(L.s);
      ink.style.left = cellX(a0) + 'px';
      ink.style.top = cellY(a0) + 'px';
      updateRecentEcho();
      return;
    }
    var active = state.loops.length;
    var containerWidth = (wrap && wrap.clientWidth) ? wrap.clientWidth : L.w;
    var availableHeight = (wrap && wrap.clientHeight) ? wrap.clientHeight : 0;
    if (availableHeight > 0 && feedbackEl) {
      var fcs = getComputedStyle(feedbackEl);
      var statusH = feedbackEl.getBoundingClientRect().height +
        (parseFloat(fcs.marginTop) || 0) + (parseFloat(fcs.marginBottom) || 0);
      availableHeight = Math.max(0, availableHeight - statusH);
    }
    var target = Math.min(0.86 * containerWidth, availableHeight * 0.72);
    if (!isFinite(target) || target <= 0) target = L.s;
    if (target < 232) target = 232;
    if (target > 720) target = 720;
    target = Math.round(target);
    layer.style.width = target + 'px';
    layer.style.height = target + 'px';
    svg.style.width = target + 'px';
    svg.style.height = target + 'px';
    svg.setAttributeNS(null, 'viewBox', cellX(active) + ' ' + cellY(active) + ' ' + L.s + ' ' + L.s);
    sizeInk(target);
    ink.style.left = '0px';
    ink.style.top = '0px';
    if (wrap) wrap.scrollTop = 0;
    updateRecentEcho();
  }
  function setViewMode(mode) {
    if (mode !== 'focus' && mode !== 'sheet') return;
    if (currentView() === mode) return;
    state.settings.view = mode;
    track('game:view', mode);
    applyViewAttr();
    renderScene();
    updateViewToggle();
    applyFocusLayout();
    refreshNote();
    if (mode === 'sheet') {
      try { scrollToCell(state.loops.length); } catch (e) { /* ignore */ }
      rememberView();
    } else {
      if (wrap) wrap.scrollTop = 0;
      rememberView();
    }
    announce(mode === 'focus' ? 'One card.' : 'Sheet view.');
    save();
  }
  function toggleView() {
    setViewMode(currentView() === 'focus' ? 'sheet' : 'focus');
  }
  function restoreReplayView() {
    if (replayPrevView && replayPrevView !== 'sheet') {
      state.settings.view = replayPrevView;
      applyViewAttr();
      renderScene();
      updateViewToggle();
      applyFocusLayout();
    }
    replayPrevView = null;
  }
  function scrollToCell(cell) {
    if (!wrap) return;
    if (currentView() === 'focus') return;
    var top = cellY(cell);
    var bottom = top + L.s;
    var viewTop = wrap.scrollTop;
    var viewBottom = viewTop + wrap.clientHeight;
    var pad = L.g * 2;
    if (top - pad < viewTop) {
      wrap.scrollTop = Math.max(0, top - pad);
    } else if (bottom + pad > viewBottom) {
      wrap.scrollTop = bottom + pad - wrap.clientHeight;
    }
  }

  function rememberView() {
    if (!state.view) state.view = { scrollTop: 0, active: 0 };
    state.view.scrollTop = wrap ? wrap.scrollTop : 0;
    state.view.active = state.loops.length;
  }

  function restoreView() {
    var cell = state.loops.length;
    var target;
    if (!wrap) return;
    if (currentView() === 'focus') { wrap.scrollTop = 0; rememberView(); return; }
    target = cellY(cell) - (wrap.clientHeight - L.s) / 2;
    if (target < 0) target = 0;
    wrap.scrollTop = target;
    rememberView();
  }

  function markResume() {
    var last = state.lastSeen || 0;
    if (!last) return;
    if ((Date.now() - last) > 6 * 60 * 60 * 1000) return;
    root.setAttribute('data-resume', '');
    setTimeout(function () { root.removeAttribute('data-resume'); }, 1200);
  }

  function setProgressTitle(n) {
    document.title = n === 1 ? 'Pulli \u00b7 1 dot' : 'Pulli \u00b7 ' + n + ' dots';
  }

  function restoreTitle() {
    document.title = baseTitle;
  }

  function getReplayBtn() { return document.getElementById('replay-btn'); }

  function stopReplay() {
    replayGen++;
    replayActive = false;
    var btn = getReplayBtn();
    if (btn) btn.textContent = 'Replay the sheet';
    undoBtn.disabled = sharedMode ? true : (state.loops.length === 0);
    saveBtn.disabled = state.loops.length === 0;
    syncShareBtn();
    if (exportPngBtn) exportPngBtn.disabled = false;
    var clear = clearBtn;
    if (clear) clear.disabled = sharedMode;
    // restore final state
    restoreFinalFromReplay();
    restoreReplayView();
    announce('Replay stopped.');
  }

  function restoreFinalFromReplay() {
    var i, j, loop, path, dotsArr, key, node;
    var paths = gLoops ? gLoops.querySelectorAll('path.loop') : [];
    // clear dash styles
    for (i = 0; i < paths.length; i++) {
      paths[i].style.strokeDasharray = '';
      paths[i].style.strokeDashoffset = '';
    }
    // restore inked classes from state
    var allDots = gDots ? gDots.querySelectorAll('.dot') : [];
    for (i = 0; i < allDots.length; i++) allDots[i].classList.remove('inked');
    for (i = 0; i < state.loops.length; i++) {
      loop = state.loops[i];
      for (j = 0; j < loop.dots.length; j++) {
        node = dotNodes[dotKey(loop.cell, loop.dots[j])];
        if (node) node.classList.add('inked');
      }
    }
  }

  function startReplay() {
    var n;
    var i;
    var btn;
    if (replayActive) return;
    if (sharedMode) { announce('Cannot replay a shared sheet.'); return; }
    n = state.loops.length;
    if (!n) { announce('The sheet is empty.'); return; }
    track('game:replay', n);
    closeAbout && closeAbout();
    replayActive = true;
    replayGen++;
    var gen = replayGen;
    replayPrevView = currentView();
    if (replayPrevView !== 'sheet') {
      state.settings.view = 'sheet';
      applyViewAttr();
      renderScene();
      updateViewToggle();
      applyFocusLayout();
    }
    btn = getReplayBtn();
    if (btn) btn.textContent = 'Stop';
    undoBtn.disabled = true;
    saveBtn.disabled = true;
    if (shareBtn) shareBtn.disabled = true;
    if (exportPngBtn) exportPngBtn.disabled = true;
    if (clearBtn) clearBtn.disabled = true;
    announce('Replaying ' + n + ' loops');

    if (reduced) {
      // Reduced motion: fade in over 200ms
      var overlay = document.createElement('div');
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.01);pointer-events:none;opacity:0;transition:opacity 200ms;';
      document.body.appendChild(overlay);
      requestAnimationFrame(function () { overlay.style.opacity = '1'; });
      setTimeout(function () {
        if (gen !== replayGen) { if (overlay.parentNode) overlay.parentNode.removeChild(overlay); return; }
        overlay.style.opacity = '0';
        setTimeout(function () {
          if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
          restoreFinalFromReplay();
          replayActive = false;
          btn = getReplayBtn();
          if (btn) btn.textContent = 'Replay the sheet';
          undoBtn.disabled = sharedMode ? true : (state.loops.length === 0);
          saveBtn.disabled = state.loops.length === 0;
          syncShareBtn();
          if (exportPngBtn) exportPngBtn.disabled = false;
          if (clearBtn) clearBtn.disabled = sharedMode;
          restoreReplayView();
        announce('Replay finished.');
        }, 200);
      }, 200);
      return;
    }

    // Normal: clear all inked dots, then animate loops
    var allDots = gDots ? gDots.querySelectorAll('.dot') : [];
    for (i = 0; i < allDots.length; i++) allDots[i].classList.remove('inked');
    var paths = gLoops ? gLoops.querySelectorAll('path.loop') : [];
    // Clear styles
    for (i = 0; i < paths.length; i++) {
      paths[i].style.strokeDasharray = '';
      paths[i].style.strokeDashoffset = '';
    }
    playLoopStep(0, gen);
  }

  function playLoopStep(idx, gen) {
    var n = state.loops.length;
    var paths;
    var path;
    var loop;
    var len;
    var startTime;
    var dur = 180;
    var interval = 125; // ~8 per second
    var btn;
    if (!replayActive || gen !== replayGen) return;
    if (idx >= n) {
      // done
      setTimeout(function () {
        if (gen !== replayGen) return;
        restoreFinalFromReplay();
        replayActive = false;
        btn = getReplayBtn();
        if (btn) btn.textContent = 'Replay the sheet';
        undoBtn.disabled = sharedMode ? true : (state.loops.length === 0);
        saveBtn.disabled = state.loops.length === 0;
        syncShareBtn();
        if (exportPngBtn) exportPngBtn.disabled = false;
        if (clearBtn) clearBtn.disabled = sharedMode;
        restoreReplayView();
        announce('Replay finished.');
      }, dur + 50);
      return;
    }
    paths = gLoops.querySelectorAll('path.loop');
    path = paths[idx];
    loop = state.loops[idx];
    if (path) {
      try { len = path.getTotalLength(); } catch (e) { len = 100; }
      path.style.strokeDasharray = String(len);
      path.style.strokeDashoffset = String(len);
      // scroll to cell
      try { scrollToCell(loop.cell); } catch (e) { /* ignore */ }
      // play tone
      try { tone(noteFor(idx), 0.18, 'sine', 0.04); } catch (e) { /* ignore */ }
      startTime = performance.now();
      (function animate(now) {
        var t, ease, pth, j, node;
        if (gen !== replayGen || !replayActive) return;
        t = Math.min(1, (now - startTime) / dur);
        ease = 1 - Math.pow(1 - t, 3);
        pth = paths[idx];
        if (pth) pth.style.strokeDashoffset = String(len * (1 - ease));
        if (t < 1) {
          requestAnimationFrame(animate);
        } else {
          // fill dots
          if (loop && loop.dots) {
            for (j = 0; j < loop.dots.length; j++) {
              node = dotNodes[dotKey(loop.cell, loop.dots[j])];
              if (node) node.classList.add('inked');
            }
          }
        }
      })(startTime);
    }
    setTimeout(function () {
      playLoopStep(idx + 1, gen);
    }, interval);
  }

  var announceLockedUntil = 0;
  function announce(text) {
    if (Date.now() < announceLockedUntil) return;
    if (live) live.textContent = text;
  }

  /* Cell coordinates to CSS pixels inside #sheet-layer. In focus view the
     whole active cell is scaled to fill the layer; in sheet view the layer is
     the unscaled sheet. Using raw cell units would misplace the note and the
     ring in focus view (the default). */
  function feedbackPoint(p) {
    if (currentView() === 'focus') {
      var target = parseFloat(layer.style.width) || L.s;
      return { x: p.x * target, y: p.y * target };
    }
    return {
      x: cellX(state.loops.length) + p.x * L.s,
      y: cellY(state.loops.length) + p.y * L.s
    };
  }

  /* The same news as #live, but on screen for a sighted player. One reserved
     line under the card, replaced rather than stacked, so showing it never
     moves the card or draws over the sheet. A ttl of 0 means "keep it until
     the stroke ends". */
  function showFeedback(text, ttl) {
    if (!feedbackEl) return;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    if (feedbackFadeTimer) clearTimeout(feedbackFadeTimer);
    feedbackTimer = 0;
    feedbackFadeTimer = 0;
    errorVisible = false;
    feedbackEl.textContent = text;
    feedbackEl.classList.remove('is-fading', 'is-error');
    feedbackEl.classList.add('is-visible');
    if (!ttl || ttl <= 0) return;
    if (reduced) {
      // Reduced motion: it still arrives and leaves on a timer, without a fade.
      feedbackFadeTimer = setTimeout(function () {
        feedbackEl.classList.remove('is-visible');
        feedbackEl.textContent = '';
        feedbackFadeTimer = 0;
      }, ttl);
      return;
    }
    feedbackFadeTimer = setTimeout(function () {
      feedbackEl.classList.add('is-fading');
    }, Math.max(0, ttl - 300));
    feedbackTimer = setTimeout(function () {
      feedbackEl.classList.remove('is-visible', 'is-fading');
      feedbackEl.textContent = '';
      feedbackTimer = 0;
      feedbackFadeTimer = 0;
    }, ttl);
  }

  /* A failure is different from a fit/result: it stays on screen until the
     player dismisses it. No fade timer, no auto-clear — only the Dismiss
     button, Escape, or the start of the next stroke calls clearFeedback().
     The ✕ and the words carry the meaning; the red is a redundant cue. */
  function showError(text) {
    if (!toastEl) return;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    if (feedbackFadeTimer) clearTimeout(feedbackFadeTimer);
    feedbackTimer = 0;
    feedbackFadeTimer = 0;
    errorVisible = true;
    // The toast is its OWN fixed element: the metrics line under the card
    // keeps its reserved height in flow, so showing an error can never move
    // the card.
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-fading');
      feedbackEl.textContent = '';
    }
    toastEl.innerHTML = '<span class="feedback-icon" aria-hidden="true">\u2715</span>' +
      '<span class="feedback-text">' + text + '</span>' +
      '<button type="button" class="feedback-dismiss" id="feedback-dismiss">Dismiss</button>';
    toastEl.hidden = false;
  }

  function syncHint() {
    if (!hint) return;
    var hide = state.loops.length > 0;
    hint.classList.toggle('hint--reserved', hide);
    hint.setAttribute('aria-hidden', String(hide));
  }

  function clearFeedback() {
    if (feedbackTimer) clearTimeout(feedbackTimer);
    if (feedbackFadeTimer) clearTimeout(feedbackFadeTimer);
    feedbackTimer = 0;
    feedbackFadeTimer = 0;
    errorVisible = false;
    if (feedbackEl) {
      feedbackEl.classList.remove('is-visible', 'is-fading');
      feedbackEl.textContent = '';
    }
    if (toastEl) {
      toastEl.hidden = true;
      toastEl.textContent = '';
    }
  }

  var shareBtnTimer = 0;
  function showStatus(text, ttl) {
    if (live) live.textContent = text;
    showFeedback(text, ttl || 2200);
  }
  function flashShareBtn(text) {
    if (!shareBtn) return;
    if (shareBtnTimer) clearTimeout(shareBtnTimer);
    shareBtn.textContent = text;
    shareBtnTimer = setTimeout(function () {
      shareBtn.textContent = sharedMode ? 'Save a copy' : 'Share sheet';
      shareBtnTimer = 0;
    }, 1500);
  }

  function showCrossMark(p) {
    hideCrossMark();
    if (!crossMarkEl || !p) return;
    // Never let the ring sit over a dot's centre; the status line still
    // carries the failure message.
    var scale = currentView() === 'focus'
      ? (parseFloat(layer.style.width) || L.s)
      : L.s;
    var di;
    for (di = 0; di < DOTS * DOTS; di++) {
      var dp = dotXY(di);
      if (Math.hypot((p.x - dp.x) * scale, (p.y - dp.y) * scale) <= 16) return;
    }
    var c = feedbackPoint(p);
    crossMarkEl.style.left = c.x + 'px';
    crossMarkEl.style.top = c.y + 'px';
    crossMarkEl.hidden = false;
    crossMarkTimer = setTimeout(hideCrossMark, 800);
  }

  function hideCrossMark() {
    if (crossMarkTimer) clearTimeout(crossMarkTimer);
    crossMarkTimer = 0;
    if (crossMarkEl) crossMarkEl.hidden = true;
  }

  function rewardPath(path) {
    var len;
    var start;
    var dur = 280;
    if (!path || reduced) return;
    try { len = path.getTotalLength(); } catch (e) { return; }
    if (!len || !isFinite(len)) return;
    path.style.strokeDasharray = String(len);
    path.style.strokeDashoffset = String(len);
    start = performance.now();
    (function step(now) {
      var t = Math.min(1, (now - start) / dur);
      var ease = 1 - Math.pow(1 - t, 3);
      path.style.strokeDashoffset = String(len * (1 - ease));
      if (t < 1) {
        requestAnimationFrame(step);
      } else {
        path.style.strokeDasharray = '';
        path.style.strokeDashoffset = '';
      }
    })(start);
  }

  function positionMarker() {
    var cell = state.loops.length;
    var cols = (L && L.cols) ? L.cols : 1;
    var col = (cell % cols) + 1;
    var row = Math.floor(cell / cols) + 1;
    return 'sheet 1 \u00b7 col ' + col + ', row ' + row;
  }
  function refreshNote() {
    if (sharedMode) {
      note.textContent = 'A shared sheet, read only. Shown in sheet view. ' + positionMarker();
      return;
    }
    if (storageBroken || saveWarned) {
      note.textContent = REFUSED_MSG;
      return;
    }
    if (loadMessage) {
      // A corrupt/dropped load stays visible on the status line until the
      // next visit, so the loss is never silent.
      note.textContent = loadMessage + ' ' + positionMarker();
      return;
    }
    if (saveWarned) return;
    var open = state.loops.length < MAX_LOOPS;
    var base = open
      ? 'Kept in this browser. No account, no sync.'
      : 'The sheet is full. Save it, or clear it from the controls.';
    note.textContent = base + ' ' + positionMarker();
  }
  function resamplePolyline(pts, n) {
    var arr = (pts || []).map(function (p) {
      return Array.isArray(p) ? { x: p[0], y: p[1] } : { x: p.x, y: p.y };
    });
    if (arr.length < 2) return null;
    var segs = [];
    var total = 0;
    var i;
    for (i = 0; i < arr.length; i++) {
      var a = arr[i];
      var b = arr[(i + 1) % arr.length];
      var dx = b.x - a.x;
      var dy = b.y - a.y;
      var len = Math.hypot(dx, dy);
      segs.push({ a: a, b: b, len: len });
      total += len;
    }
    if (total <= 0) return null;
    var out = [];
    for (i = 0; i < n; i++) {
      var dist = (i / n) * total;
      var acc = 0;
      var seg = null;
      var j;
      for (j = 0; j < segs.length; j++) {
        if (acc + segs[j].len >= dist || j === segs.length - 1) { seg = segs[j]; break; }
        acc += segs[j].len;
      }
      if (!seg) seg = segs[segs.length - 1];
      var rem = dist - acc;
      var t = seg.len > 0 ? rem / seg.len : 0;
      if (t < 0) t = 0;
      if (t > 1) t = 1;
      out.push({ x: seg.a.x + (seg.b.x - seg.a.x) * t, y: seg.a.y + (seg.b.y - seg.a.y) * t });
    }
    return out;
  }
  function nearestDist(p, arr) {
    var best = Infinity;
    var i;
    for (i = 0; i < arr.length; i++) {
      var d = Math.hypot(p.x - arr[i].x, p.y - arr[i].y);
      if (d < best) best = d;
    }
    return best;
  }
  function computeFit(playerPts, ghostPts) {
    var N = 64;
    var A = resamplePolyline(playerPts, N);
    var B = resamplePolyline(ghostPts, N);
    if (!A || !B) return null;
    var sumA = 0;
    var sumB = 0;
    var i;
    for (i = 0; i < N; i++) { sumA += nearestDist(A[i], B); sumB += nearestDist(B[i], A); }
    var d = (sumA + sumB) / (2 * N);
    var dotSpacing = DOT_SPAN / (DOTS - 1);
    var dNorm = d / dotSpacing;
    // Piecewise mapping calibrated on 40 synthesised human-like strokes
    // (see /tmp/opencode/pulli-e2e/fitcurve.mjs). Breakpoints: dNorm -> fit.
    //   0.000 -> 100, 0.020 -> 95, 0.030 -> 75, 0.045 -> 60,
    //   0.075 -> 40, 0.110 -> 35, 0.500 -> 5, 0.600 -> 0
    var BP = [[0,100],[0.020,95],[0.030,75],[0.045,60],[0.075,40],[0.110,35],[0.500,5],[0.600,0]];
    var fit = 0;
    if (dNorm <= BP[0][0]) fit = BP[0][1];
    else if (dNorm >= BP[BP.length-1][0]) fit = BP[BP.length-1][1];
    else {
      for (var bi = 0; bi < BP.length - 1; bi++) {
        var x0 = BP[bi][0], y0 = BP[bi][1];
        var x1 = BP[bi+1][0], y1 = BP[bi+1][1];
        if (dNorm >= x0 && dNorm <= x1) {
          var t = (dNorm - x0) / (x1 - x0);
          fit = y0 + (y1 - y0) * t;
          break;
        }
      }
    }
    if (fit < 0) fit = 0;
    if (fit > 100) fit = 100;
    return Math.round(fit);
  }
  function refreshFitStats() {
    if (!state.stats) state.stats = { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 };
    if (!Array.isArray(state.stats.fits)) state.stats.fits = [];
    if (state.stats.fits.length > 20) state.stats.fits = state.stats.fits.slice(-20);
    state.stats.fitCount = state.stats.fits.length;
    state.stats.avgFit = state.stats.fits.length
      ? Math.round(state.stats.fits.reduce(function (a, b) { return a + b; }, 0) / state.stats.fits.length)
      : null;
  }
  /* COVERAGE: how much of the guide has been traced. The ghost is resampled to
     128 equal-arclength points; a point is covered once any stroke point comes
     within 0.045 of the cell (a ~3px hand wobble at usual card sizes still
     counts). Rises monotonically as the pen follows the guide. */
  function computeCoverage(playerPts, ghostPts) {
    var TOTAL = 128;
    var TOL = 0.045;
    var guide = resamplePolyline(ghostPts, TOTAL);
    if (!guide || !playerPts || !playerPts.length) return 0;
    var covered = 0;
    var i;
    for (i = 0; i < guide.length; i++) {
      if (nearestDist(guide[i], playerPts) <= TOL) covered++;
    }
    return Math.round(covered / guide.length * 100);
  }

  /* Colour rule, shared by both numbers: closeness >=60 green (the success
     threshold), 40-59 amber, <40 red. The words "Coverage"/"Closeness"
     carry the meaning without colour. */
  function metricTier(closeness) {
    return closeness >= 60 ? 'good' : closeness >= 40 ? 'warn' : 'bad';
  }

  /* The live line is owned by the stroke: no fade timer while the pen is down.
     showFeedback() with its ttl keeps the brief result/fade after commit. */
  function setFeedbackHTML(html) {
    if (!feedbackEl) return;
    if (feedbackTimer) clearTimeout(feedbackTimer);
    if (feedbackFadeTimer) clearTimeout(feedbackFadeTimer);
    feedbackTimer = 0;
    feedbackFadeTimer = 0;
    errorVisible = false;
    feedbackEl.innerHTML = html;
    feedbackEl.classList.remove('is-fading', 'is-error');
    feedbackEl.classList.add('is-visible');
  }

  /* CLOSENESS reuses computeFit — the same 64-point resampling, symmetric
     nearest-distance and calibrated curve as the stamp after a commit. Called
     every third recorded point; #live is NOT updated here, so the screen reader
     hears the result once on completion rather than every percentage change. */
  function updateLiveMetrics() {
    if (!feedbackEl || sharedMode || !state.settings || state.settings.ghosts === false) return;
    var cell = state.loops.length;
    if (cell >= MAX_LOOPS || !stroke || stroke.pts.length < 3) return;
    var mm = motifForCell(cell);
    if (!mm || !mm.pts || mm.pts.length < 2) return;
    var closeness = computeFit(stroke.pts, mm.pts);
    if (closeness == null) return;
    var coverage = computeCoverage(stroke.pts, mm.pts);
    var tier = metricTier(closeness);
    var dots = 0;
    if (stroke.pts.length >= 4) {
      var inside = dotsInside(renderedPolyline(stroke.pts, true));
      dots = inside ? inside.length : 0;
    }
    var html = 'Coverage <span class="metric metric--' + tier + '">' + coverage + '%</span>' +
      ' \u00b7 Closeness <span class="metric metric--' + tier + '">' + closeness + '%</span>' +
      (dots ? ' \u00b7 dots inside: ' + dots : '');
    setFeedbackHTML(html);
  }

  function showFit(cell, value) {
    // Only a fit the player actually sees is counted, rounded to tens.
    track('game:fit', String(Math.round(value / 10) * 10));
    track('game:fitcell', 'c' + capOrdinal(cell) + ':f' + value);
    track('game:progress', 'mfit:s' + sheetOrdinal());
    if (reduced) {
      announce('Loop closed. Closeness ' + value + '%.');
      return;
    }
    showFeedback('Loop closed \u00b7 Closeness ' + value + '%', 1250);
  }
  function commit(pts, dots) {
    var cell;
    var loop;
    var newPath;
    var nextActive;
    var rowsBefore;
    var rowsAfter;
    var i;
    var node;
    var ring;
    stroke = null;
    activePointer = null;
    restoreTitle();
    clearFeedback();
    cell = state.loops.length;
    rowsBefore = L.rows;
    rowsAfter = Math.max(2, Math.floor((cell + 1) / L.cols) + 1);
    if (L.s <= 0) {
      if (!layout()) return;
    }
    loop = {
      cell: cell,
      pts: pts.map(function (p) { return [p.x, p.y]; }),
      dots: dots,
      fit: null
    };
    state.loops.push(loop);
    state.stats.streak += 1;
    state.stats.best = Math.max(state.stats.best, state.stats.streak);

    tone(noteFor(state.stats.streak - 1), 0.34, 'sine', 0.06);
    tone(noteFor(state.stats.streak - 1) * 1.5, 0.5, 'sine', 0.022);
    if (state.settings.sound && typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(10); } catch (e) { /* vibration is optional */ }
    }

    nextActive = state.loops.length;
    if (rowsAfter !== rowsBefore) {
      // New row: grow the grid without rebuilding existing cells.
      L.rows = rowsAfter;
      L.h = L.g * 2 + L.rows * L.s + (L.rows - 1) * L.g;
      svg.setAttribute('viewBox', '0 0 ' + L.w + ' ' + L.h);
      (function () {
        var r = Math.max(1.6, L.s * 0.019);
        var frag = document.createDocumentFragment();
        var c2, i2, p2, dot2, ring2, key2;
        for (c2 = rowsBefore * L.cols; c2 < L.rows * L.cols; c2++) {
          ring2 = el('rect', {
            class: 'cell-ring',
            x: round(cellX(c2) + L.s * 0.06),
            y: round(cellY(c2) + L.s * 0.06),
            width: round(L.s * 0.88),
            height: round(L.s * 0.88),
            rx: round(L.s * 0.08)
          });
          ringNodes[c2] = ring2;
          frag.appendChild(ring2);
          for (i2 = 0; i2 < DOTS * DOTS; i2++) {
            p2 = dotXY(i2);
            key2 = dotKey(c2, i2);
            dot2 = el('circle', {
              class: 'dot',
              'data-cell': c2,
              'data-dot': i2,
              cx: round(cellX(c2) + p2.x * L.s),
              cy: round(cellY(c2) + p2.y * L.s),
              r: round(r)
            });
            dotNodes[key2] = dot2;
            frag.appendChild(dot2);
          }
        }
        gDots.appendChild(frag);
      })();
    }
    // Append the new loop and advance the live cell in place (synchronous, visible).
    gLoops.appendChild(loopNode(loop));
    ring = ringNodes[cell];
    if (ring) ring.classList.remove('live');
    for (i = 0; i < DOTS * DOTS; i++) {
      node = dotNodes[dotKey(cell, i)];
      if (node) node.classList.remove('live');
    }
    for (i = 0; i < dots.length; i++) {
      node = dotNodes[dotKey(cell, dots[i])];
      if (node) node.classList.add('inked');
    }
    if (nextActive < MAX_LOOPS) {
      ring = ringNodes[nextActive];
      if (ring) ring.classList.add('live');
      for (i = 0; i < DOTS * DOTS; i++) {
        node = dotNodes[dotKey(nextActive, i)];
        if (node) node.classList.add('live');
      }
    }
    // In focus view only the active cell is in the DOM. Rebuild it so the
    // newly opened cell carries the live ring/dots for the next stroke.
    if (currentView() === 'focus') renderScene();
    root.dataset.density = nextActive >= 18 ? '2' : nextActive >= 6 ? '1' : '0';
    undoBtn.disabled = false;
    saveBtn.disabled = false;
    syncShareBtn();
    placeInk();

    newPath = gLoops.lastChild;
    Array.prototype.forEach.call(gLoops.querySelectorAll('.loop--recent'), function (old) {
      old.classList.remove('loop--recent');
      old.removeAttribute('transform');
    });
    newPath.classList.add('loop--recent');
    updateRecentEcho();
    scrollToCell(cell);
    rememberView();
    syncHint();

    sessionLoopsClosed += 1;
    trackLoop(state.loops.length, dots.length);
    track('game:card', 'c' + capOrdinal(cell) + ':g' + state.grid);
    track('game:progress', 'mloop:s' + sheetOrdinal());
    announce(dots.length === 1
      ? 'Loop closed around one dot.'
      : 'Loop closed around ' + dots.length + ' dots.');
    renderGhost();
    (function (cell, loopRef) {
      var motifPts = null;
      if (!sharedMode && state.settings && state.settings.ghosts !== false) {
        var mm = motifForCell(cell);
        if (mm && mm.pts && mm.pts.length >= 2) motifPts = mm.pts;
      }
      if (!motifPts) return;
      setTimeout(function () {
        if (state.loops.indexOf(loopRef) === -1) return;
        var fit = computeFit(loopRef.pts, motifPts);
        if (fit == null) return;
        loopRef.fit = fit;
        state.stats.fits.push(fit);
        if (state.stats.fits.length > 20) state.stats.fits.shift();
        refreshFitStats();
        showFit(cell, fit);
        updateAbout();
        saveDirty = true; flushSave();
      }, 0);
    })(cell, loop);
    schedulePostCommit(nextActive < 8);
    requestAnimationFrame(function () { rewardPath(newPath); });
  }
  /* ---------------------------------------------------------------- actions */

  function undo() {
    if (sharedMode) { announce('This shared sheet is read only.'); return; }
    if (!state.loops.length) return;
    flushSave();
    bumpAnim();
    busy = false;
    if (stroke) {
      stroke = null;
      activePointer = null;
    }
    ctx.clearRect(0, 0, inkCss, inkCss);
    var lastLoop = state.loops.length ? state.loops[state.loops.length - 1] : null;
    state.loops.pop();
    state.stats.streak = 0;
    if (lastLoop && typeof lastLoop.fit === 'number') {
      if (state.stats.fits && state.stats.fits.length) state.stats.fits.pop();
      refreshFitStats();
    }
    if (layout()) { renderScene(); placeInk(); scrollToCell(state.loops.length); rememberView(); }
    tone(180, 0.16, 'triangle', 0.04, 140);
    saveDirty = true; flushSave();
    updateAbout();
    renderGhost();
    announce('Undone. Those dots are blank again.');
  }

  function disarmClear(announceIt) {
    if (clearTimer) {
      clearTimeout(clearTimer);
      clearTimer = 0;
    }
    if (!armed) return;
    armed = false;
    clearBtn.textContent = 'Clear the sheet';
    if (announceIt) announce('Clear cancelled.');
  }

  function clearSheet() {
    if (sharedMode) { announce('This shared sheet is read only.'); return; }
    if (!state.loops.length) { announce('The sheet is already blank.'); return; }
    if (!armed) {
      armed = true;
      clearBtn.textContent = 'Really clear it?';
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(function () {
        disarmClear(false);
      }, 4000);
      announce('Press clear again to erase the sheet.');
      return;
    }
    flushSave();
    disarmClear(false);
    bumpAnim();
    busy = false;
    if (stroke) {
      stroke = null;
      activePointer = null;
    }
    ctx.clearRect(0, 0, inkCss, inkCss);
    state.loops = [];
    state.stats = { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 };
    refreshFitStats();
    if (layout()) { renderScene(); placeInk(); scrollToCell(state.loops.length); rememberView(); }
    saveDirty = true; flushSave();
    updateAbout();
    renderGhost();
    tone(160, 0.3, 'sine', 0.05, 90);
    announce('The sheet is blank again.');
  }
  var newSheetArmed = false;
  var newSheetTimer = 0;
  function disarmNewSheet(announceIt) {
    if (newSheetTimer) { clearTimeout(newSheetTimer); newSheetTimer = 0; }
    if (!newSheetArmed) return;
    newSheetArmed = false;
    var b = document.getElementById('new-sheet');
    if (b) b.textContent = 'Start a new sheet';
    if (announceIt) announce('New sheet cancelled.');
  }
  function archiveAndReset() {
    var archivedLoops = state.loops.length;
    var doneSheet = sheetOrdinal();  // sheet being archived, before sheetsDone increments
    var sheets;
    var tail;
    var next = state.grid;
    if (archivedLoops > 0) {
      sheets = loadSheets();
      sheets.push({
        grid: state.grid,
        loops: state.loops.map(function (l) {
          return { cell: l.cell, pts: l.pts.map(function (p) { return [p[0], p[1]]; }), dots: l.dots.slice(), fit: l.fit };
        }),
        fits: (state.stats && Array.isArray(state.stats.fits)) ? state.stats.fits.slice() : [],
        endedAt: Date.now()
      });
      saveSheets(sheets);
      state.sheetsDone = (state.sheetsDone || 0) + 1;
      if (state.sheetsDone === 1) {
        next = archivedLoops >= 12 ? 4 : 3;
      } else {
        if (archivedLoops >= 20) next = 5;
        else if (archivedLoops >= 12 && state.grid < 4) next = 4;
        else next = state.grid;
      }
      track('game:progress', 'mdone:s' + doneSheet);
      track('game:newsheet', String(next));
      // onDown's !started guard fires only on the first ever stroke, so each
      // archived sheet must announce its own start here. `next` holds the grid
      // chosen above; state.grid is still the old grid until it is assigned below.
      var startedSheet = sheetOrdinal();  // post-increment: the new sheet
      track('game:sheet', 's' + startedSheet + ':g' + next);
      track('game:progress', 'mstart:s' + startedSheet);
      // The every-tenth rule would skip the final loop of a short sheet, so
      // report that tail as the sheet is archived.
      if (loopTailEmittedAt !== archivedLoops) {
        tail = state.loops[state.loops.length - 1];
        if (tail) { track('game:loop', tail.dots.length); loopTailEmittedAt = archivedLoops; }
      }
    }
    state.loops = [];
    state.stats = { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 };
    state.grid = next;
    DOTS = next;
    state.view = { scrollTop: 0, active: 0 };
    state.lastSeen = Date.now();
    save();
    if (layout()) { renderScene(); placeInk(); }
    updateAbout();
    clearGhost();
    renderGhost();
    announce('New sheet. Grid ' + next + ' by ' + next + '.');
  }
  function startNewSheet() {
    if (!newSheetArmed) {
      newSheetArmed = true;
      var b = document.getElementById('new-sheet');
      if (b) b.textContent = 'Really start new?';
      if (newSheetTimer) clearTimeout(newSheetTimer);
      newSheetTimer = setTimeout(function () { disarmNewSheet(false); }, 4000);
      announce('Press start new sheet again to archive and reset.');
      return;
    }
    disarmNewSheet(false);
    archiveAndReset();
  }
  var shareInFlight = false;
  var saveDirty = false;
  var saveTimer = 0;

  function flushSave() {
    if (!saveDirty) return false;
    if (sharedMode) { saveDirty = false; return false; }
    saveDirty = false;
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    return save();
  }

  function scheduleSave() {
    if (sharedMode) return;
    saveDirty = true;
    if (saveTimer) return;
    var run = function () {
      saveTimer = 0;
      if (saveDirty) flushSave();
    };
    if (window.requestIdleCallback) {
      saveTimer = 1;
      window.requestIdleCallback(function () { run(); }, { timeout: 500 });
    } else {
      saveTimer = setTimeout(run, 500);
    }
  }

  function schedulePostCommit(immediate) {
    var run = function () {
      if (!saveWarned) refreshNote();
      updateAbout();
      saveDirty = true;
      if (immediate) { flushSave(); } else { scheduleSave(); }
    };
    if (immediate) { run(); return; }
    if (window.requestIdleCallback) {
      window.requestIdleCallback(function () { run(); }, { timeout: 500 });
    } else {
      setTimeout(run, 0);
    }
  }

  function shareSheet() {
    var loops;
    var max;
    var sheet;
    var url;
    var timeoutId;
    var done;
    var hashPart;
    var tokenPart;
    if (shareInFlight) return;
    if (sharedMode) { adoptShared(); return; }
    if (!state.loops.length) return;
    flushSave();
    max = (window.PulliShare && window.PulliShare.MAX_LOOPS_FOR_LINK) || state.loops.length;
    loops = state.loops.slice(0, Math.min(max, state.loops.length));
    sheet = { loops: loops.map(function (loop) {
      return { cell: loop.cell, pts: loop.pts.map(function (p) { return [p[0], p[1]]; }), dots: loop.dots.slice() };
    }) };
    try {
      url = window.PulliShare.linkFor(sheet);
    } catch (e) {
      track('game:share', 'failed');
      showStatus('Could not make a link for this sheet.'); flashShareBtn('Copy failed');
      return;
    }
    hashPart = url.indexOf('#') >= 0 ? url.slice(url.indexOf('#')) : '';
    tokenPart = hashPart.startsWith('#s=') ? hashPart.slice(3) : (hashPart.length > 1 ? hashPart.slice(1) : '');
    shareInFlight = true;
    announce('Making a link…');
    done = false;
    function finishFail() {
      if (done) return;
      done = true;
      track('game:share', 'failed');
      shareInFlight = false;
      try {
        history.replaceState(null, '', location.pathname + location.search + (tokenPart ? '#s=' + tokenPart : ''));
      } catch (e2) { /* ignore */ }
      announceLockedUntil = Date.now() + 3000;
      showStatus('Could not copy the link. It is in the address bar — copy it from there.'); flashShareBtn('Copy failed');
    }
    function finishOk(kind) {
      if (done) return;
      done = true;
      track('game:share', kind === 'fallback' ? 'fallback' : 'copied');
      shareInFlight = false;
      showStatus('Link copied. It carries ' + loops.length + (loops.length === 1 ? ' loop.' : ' loops.')); flashShareBtn('Copied');
    }
    function copiedWithFallback() { finishOk('fallback'); }
    timeoutId = setTimeout(function () { finishFail(); }, 900);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () {
        clearTimeout(timeoutId);
        finishOk('copied');
      }, function () {
        clearTimeout(timeoutId);
        // try fallback
        fallbackCopyLink(url, loops.length, copiedWithFallback, finishFail);
      });
      return;
    }
    clearTimeout(timeoutId);
    fallbackCopyLink(url, loops.length, copiedWithFallback, finishFail);
  }

  function fallbackCopyLink(url, count, onOk, onFail) {
    var ta;
    var ok = false;
    try {
      ta = document.createElement('textarea');
      ta.value = url;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) { ok = false; }
    if (ok) {
      if (onOk) onOk(); else { showStatus('Link copied. It carries ' + count + (count === 1 ? ' loop.' : ' loops.')); flashShareBtn('Copied'); }
    } else {
      if (onFail) onFail();
    }
  }

  function readSharedHash() {
    if (!window.PulliShare || !window.PulliShare.read) return null;
    try { return window.PulliShare.read(); } catch (e) { return null; }
  }

  function enterSharedMode(sharedSheet) {
    var loops = [];
    var i;
    var loop;
    if (!sharedMode) localState = state;
    sharedMode = true;
    for (i = 0; i < sharedSheet.loops.length && loops.length < MAX_LOOPS; i++) {
      loop = validLoop(sharedSheet.loops[i], i);
      if (loop) loops.push(loop);
    }
    state = {
      grid: localState ? (localState.grid || 5) : 5,
      sheetsDone: localState ? (localState.sheetsDone || 0) : 0,
      loops: loops,
      stats: { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 },
      settings: localState ? { sound: !(localState.settings && localState.settings.sound === false), ghosts: !(localState.settings && localState.settings.ghosts === false), view: 'sheet' } : { sound: true, ghosts: true, view: 'sheet' },
      view: { scrollTop: 0, active: loops.length },
      lastSeen: 0
    };
    DOTS = state.grid;
    clearGhost();
    updateGhostToggle();
    updateViewToggle();
    applyViewAttr();
    if (layout()) { renderScene(); placeInk(); restoreView(); }
    ink.hidden = true;
    clearGhost();
    if (shareBtn) shareBtn.textContent = 'Save a copy';
    syncShareBtn();
    undoBtn.disabled = true;
    saveBtn.disabled = loops.length === 0;
    note.textContent = 'A shared sheet, read only. Shown in sheet view.';
    announce('A shared sheet, read only.');
  }

  function leaveSharedMode() {
    var raw;
    var next;
    if (!sharedMode) return;
    sharedMode = false;
    next = localState || load() || { grid: 3, sheetsDone: 0, loops: [], stats: { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 }, settings: { sound: true, ghosts: true }, view: { scrollTop: 0, active: 0 }, lastSeen: 0 };
    state = next;
    localState = null;
    if (shareBtn) { shareBtn.textContent = 'Share sheet'; }
    if (layout()) { renderScene(); placeInk(); }
    DOTS = state.grid;
    applyViewAttr();
    updateViewToggle();
    updateAbout();
    updateGhostToggle();
    saveBtn.disabled = state.loops.length === 0;
    undoBtn.disabled = state.loops.length === 0;
    syncShareBtn();
    syncHint();
    if (state.loops.length) restoreView();
    renderGhost();
  }

  function adoptShared() {
    var ownRaw = null;
    var own;
    var key;
    var msg;
    if (!sharedMode) return;
    try { ownRaw = localStorage.getItem(STORE_KEY); } catch (e) { ownRaw = null; }
    own = null;
    if (ownRaw) {
      try { own = JSON.parse(ownRaw); } catch (e2) { own = null; }
    }
    if (own && Array.isArray(own.loops) && own.loops.length > 0) {
      key = 'pulli.sheet.shared.v1';
      msg = 'Saved a copy under a separate shared key. Your own sheet was left alone.';
    } else {
      key = STORE_KEY;
      msg = 'Saved a copy as your sheet.';
    }
    try {
      localStorage.setItem(key, JSON.stringify({
        grid: state.grid,
        sheetsDone: state.sheetsDone,
        loops: state.loops,
        stats: { streak: 0, best: 0, fits: [], avgFit: null, fitCount: 0 },
        settings: (localState && localState.settings) || { sound: true, ghosts: true },
        view: { scrollTop: 0, active: state.loops.length },
        lastSeen: Date.now()
      }));
      announce(msg);
      if (key === STORE_KEY) {
        // Adopted copy is now the live local sheet: leave read-only mode.
        sharedMode = false;
        if (state && state.settings) state.settings.view = (localState && localState.settings && localState.settings.view) || 'focus';
        if (state) state.grid = (localState && localState.grid) || state.grid || 3;
        DOTS = state.grid;
        localState = null;
        if (shareBtn) { shareBtn.textContent = 'Share sheet'; }
        applyViewAttr();
        updateViewToggle();
        if (layout()) { renderScene(); placeInk(); }
        updateAbout();
        updateGhostToggle();
        saveBtn.disabled = state.loops.length === 0;
        undoBtn.disabled = state.loops.length === 0;
        syncShareBtn();
        syncHint();
        if (state.loops.length) restoreView();
        renderGhost();
      }
    } catch (e) {
      announce('This browser refused to store the copy.');
    }
  }

  function syncFromHash() {
    var shared;
    var h;
    var tok;
    var max;
    var curSheet;
    var curToken;
    try {
      if (window.PulliShare && window.PulliShare.read) {
        shared = window.PulliShare.read();
      } else {
        shared = null;
      }
    } catch (e) { shared = null; }
    if (shared && shared.sheet && Array.isArray(shared.sheet.loops)) {
      // Ignore if identical to current in-memory sheet
      try {
        max = (window.PulliShare && window.PulliShare.MAX_LOOPS_FOR_LINK) || 50;
        curSheet = { loops: state.loops.slice(0, Math.min(max, state.loops.length)).map(function (l) {
          return { cell: l.cell, pts: l.pts.map(function (p) { return [p[0], p[1]]; }), dots: l.dots.slice() };
        }) };
        curToken = window.PulliShare.linkFor(curSheet);
        curToken = curToken.indexOf('#s=') >= 0 ? curToken.slice(curToken.indexOf('#s=') + 3) : '';
        h = location.hash || '';
        if (h.charAt(0) === '#') h = h.slice(1);
        tok = h.indexOf('s=') === 0 ? h.slice(2) : h;
        if (tok && tok === curToken) return true;
      } catch (e2) { /* proceed */ }
      enterSharedMode(shared.sheet);
      return true;
    }
    if (sharedMode) leaveSharedMode();
    return false;
  }

  function savePngInner() {
    var copy = svg.cloneNode(true);
    var svgRect = svg.getBoundingClientRect();
    var cssW = Math.max(1, Math.round(svgRect.width));
    var cssH = Math.max(1, Math.round(svgRect.height));
    var scale = 2;
    var w = Math.round(cssW * scale);
    var h = Math.round(cssH * scale);
    var maxEdge = 4096;
    var paper;
    var ink;
    var dotCol;
    var kumkum;
    var url;
    var img;
    var limit;
    if (maxEdge > 0 && (w > maxEdge || h > maxEdge)) {
      limit = maxEdge / Math.max(w, h);
      w = Math.round(w * limit);
      h = Math.round(h * limit);
      cssW = Math.round(w / 2);
      cssH = Math.round(h / 2);
    }
    paper = (getComputedStyle(layer).backgroundColor || getComputedStyle(root).getPropertyValue('--paper') || '#f7f0e2').trim() || '#f7f0e2';
    ink = (getComputedStyle(root).getPropertyValue('--ink') || '#17140e').trim() || '#17140e';
    dotCol = (getComputedStyle(root).getPropertyValue('--dot') || '#b9ad96').trim() || '#b9ad96';
    kumkum = (getComputedStyle(root).getPropertyValue('--kumkum') || '#a3341f').trim() || '#a3341f';

    Array.prototype.forEach.call(copy.querySelectorAll('.cell-ring, .ghost'), function (n) {
      if (n.parentNode) n.parentNode.removeChild(n);
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.loop'), function (p) {
      p.setAttribute('stroke', ink);
      p.setAttribute('stroke-width', '2.6');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('fill', 'none');
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.dot'), function (d) {
      d.setAttribute('fill', d.classList.contains('inked') ? kumkum : dotCol);
    });
    copy.setAttribute('width', String(cssW));
    copy.setAttribute('height', String(cssH));
    copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

    var svgText = '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(copy);
    var blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    url = URL.createObjectURL(blob);
    img = new Image();
    img.onload = function () {
      var canvas;
      var cctx;
      try {
        canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        cctx = canvas.getContext('2d');
        cctx.fillStyle = paper;
        cctx.fillRect(0, 0, w, h);
        cctx.drawImage(img, 0, 0, w, h);
        URL.revokeObjectURL(url);
        if (canvas.toBlob) {
          canvas.toBlob(function (png) {
            var a2;
            var u2;
            if (!png) { track('err', 'export_png'); showStatus('Could not save PNG.'); return; }
            u2 = URL.createObjectURL(png);
            a2 = document.createElement('a');
            a2.href = u2;
            a2.download = 'pulli-sheet.png';
            document.body.appendChild(a2);
            a2.click();
            document.body.removeChild(a2);
            setTimeout(function () { URL.revokeObjectURL(u2); }, 2000);
            track('game:export', 'png');
            showStatus('Sheet saved as a PNG file.');
          }, 'image/png');
        } else {
          track('err', 'export_png');
          showStatus('PNG export is not available here.');
        }
      } catch (e) {
        URL.revokeObjectURL(url);
        track('err', 'export_png');
        showStatus('Could not save PNG.');
      }
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      track('err', 'export_png');
      showStatus('Could not save PNG.');
    };
    img.src = url;
  }

  function savePng() {
    // The image decoder is asynchronous; its own failure paths are tracked
    // above. This wrapper catches only the synchronous setup failures.
    try { savePngInner(); }
    catch (e) { track('err', 'export_png'); showStatus('Could not save PNG.'); }
  }

  function saveSvgInner() {
    var copy = svg.cloneNode(true);
    var text;
    var blob;
    var url;
    var a;
    copy.setAttribute('width', String(L.w));
    copy.setAttribute('height', String(L.h));
    // Ink and kumkum travel with the file: an SVG opened elsewhere has no
    // site tokens to inherit from.
    Array.prototype.forEach.call(copy.querySelectorAll('.loop'), function (p) {
      p.setAttribute('stroke', '#17140e');
      p.setAttribute('stroke-width', '2.6');
      p.setAttribute('stroke-linecap', 'round');
      p.setAttribute('stroke-linejoin', 'round');
      p.setAttribute('fill', 'none');
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.dot'), function (d) {
      d.setAttribute('fill', d.classList.contains('inked') ? '#a3341f' : '#b9ad96');
    });
    Array.prototype.forEach.call(copy.querySelectorAll('.cell-ring'), function (r) {
      r.parentNode.removeChild(r);
    });
    var bg = el('rect', { x: 0, y: 0, width: L.w, height: L.h, fill: '#f7f0e2' });
    copy.insertBefore(bg, copy.firstChild);

    text = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      new XMLSerializer().serializeToString(copy);
    blob = new Blob([text], { type: 'image/svg+xml' });
    url = URL.createObjectURL(blob);
    a = document.createElement('a');
    a.href = url;
    a.download = 'pulli-sheet.svg';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    showStatus('Sheet saved as an SVG file.');
  }

  function saveSvg() {
    try {
      saveSvgInner();
      track('game:export', 'svg');
    } catch (e) {
      track('err', 'export_svg');
      showStatus('Could not save SVG.');
    }
  }

  function loadSheets() {
    try {
      var raw = localStorage.getItem('pulli.sheets.v1');
      if (!raw) return [];
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr.slice(-5);
    } catch (e) { return []; }
  }
  function saveSheets(arr) {
    try { localStorage.setItem('pulli.sheets.v1', JSON.stringify(arr.slice(-5))); } catch (e) { /* ignore */ }
  }
  function updateAbout() {
    document.getElementById('st-loops').textContent = String(state.loops.length);
    document.getElementById('st-dots').textContent = String(
      state.loops.reduce(function (n, l) { return n + l.dots.length; }, 0)
    );
    document.getElementById('st-streak').textContent = String(state.stats.streak);
    document.getElementById('st-best').textContent = String(state.stats.best);
    refreshFitStats();
    var fitEl = document.getElementById('st-fit');
    if (fitEl) {
      var avg = state.stats.avgFit;
      var cnt = state.stats.fitCount || 0;
      fitEl.textContent = (avg == null) ? '\u2014' : (String(avg) + (cnt ? ' (' + cnt + ')' : ''));
    }
    var si = document.getElementById('sheet-info');
    if (si) {
      var line = 'Sheet ' + (state.sheetsDone + 1) + ' · grid ' + state.grid + '×' + state.grid;
      var sheets = loadSheets();
      if (sheets.length) {
        var last = sheets[sheets.length - 1];
        var avgF = (Array.isArray(last.fits) && last.fits.length)
          ? Math.round(last.fits.reduce(function (a, b) { return a + b; }, 0) / last.fits.length)
          : '\\u2014';
        var lastN = last.loops ? last.loops.length : 0;
        line += '\nLast sheet: ' + last.grid + '×' + last.grid + ', ' + lastN + (lastN === 1 ? ' loop' : ' loops') + ', avg fit ' + avgF;
      }
      si.textContent = line;
    }
  }

  /* ---- More popover --------------------------------------------------- */
  /* On phones the secondary controls live in a dialog-like panel anchored to
     the bar; on wider screens the same panel lays out inline. The buttons keep
     their ids and their event listeners in both cases. */

  function moreIsOpen() {
    return !!(moreBtn && morePanel && moreBtn.getAttribute('aria-expanded') === 'true');
  }

  /* Keep the popover inside the gap between the focus card and the bar, never
     over the drawing surface. The card shifts to the top of its free area
     while the panel is open (see styles.css); this caps the panel to whatever
     room is left there, and to 42% of the viewport. On wide screens the panel
     is inline, so no cap or shift is needed. */
  function syncMoreFit() {
    if (!moreBtn || !morePanel) return;
    if (window.matchMedia && window.matchMedia('(min-width: 900px)').matches) {
      root.removeAttribute('data-more');
      morePanel.style.maxHeight = '';
      return;
    }
    if (moreIsOpen()) root.setAttribute('data-more', 'open');
    else root.removeAttribute('data-more');
    if (!moreIsOpen()) { morePanel.style.maxHeight = ''; return; }
    var card = layer.getBoundingClientRect();
    var barTop = moreBtn.parentNode.getBoundingClientRect().top;
    var room = Math.floor(barTop - card.bottom - 10);
    if (!isFinite(room)) room = 0;
    var cap = Math.round((window.innerHeight || 0) * 0.42);
    morePanel.style.maxHeight = Math.max(72, Math.min(cap, room)) + 'px';
  }

  function openMore() {
    if (!moreBtn || !morePanel) return;
    moreBtn.setAttribute('aria-expanded', 'true');
    syncMoreFit();
    var first = morePanel.querySelector('.pill:not(:disabled)') || morePanel.querySelector('.pill');
    if (first) first.focus();
  }

  function closeMore(returnFocus) {
    if (!moreIsOpen()) return;
    moreBtn.setAttribute('aria-expanded', 'false');
    syncMoreFit();
    if (returnFocus !== false) moreBtn.focus();
  }

  /* The same .more-panel is a popover dialog below 900px and a plain inline
     group of pills from 900px up (where the More button is hidden). Its ARIA
     has to follow the layout: an inline dialog with no trigger is a lie, and a
     popover that is not a dialog has no boundary for keyboard focus. */
  var inlineMoreMq = window.matchMedia ? window.matchMedia('(min-width: 900px)') : null;

  function moreIsInline() {
    return !!(inlineMoreMq && inlineMoreMq.matches);
  }

  function syncMoreSemantics() {
    if (!morePanel) return;
    if (moreIsInline()) {
      morePanel.setAttribute('role', 'group');
      morePanel.removeAttribute('aria-modal');
    } else {
      morePanel.setAttribute('role', 'dialog');
      morePanel.setAttribute('aria-modal', 'true');
    }
  }

  /* Focus boundary for the two real dialogs. Tab and Shift+Tab cycle inside
     the container, so focus can never land on the header/footer/bar behind an
     open overlay or behind the More popover. */
  function focusableIn(container) {
    var out = [];
    if (!container) return out;
    var nodes = container.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])');
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (n.hidden || !n.getClientRects().length) continue;
      out.push(n);
    }
    return out;
  }

  function trapTab(container, e) {
    if (e.key !== 'Tab') return;
    var items = focusableIn(container);
    if (!items.length) {
      e.preventDefault();
      return;
    }
    var first = items[0];
    var last = items[items.length - 1];
    var active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  syncMoreSemantics();
  if (inlineMoreMq) {
    var onInlineChange = function () {
      syncMoreSemantics();
      // A popover open at the moment the trigger disappears has no way home.
      if (moreIsInline() && moreIsOpen()) closeMore(false);
    };
    if (inlineMoreMq.addEventListener) inlineMoreMq.addEventListener('change', onInlineChange);
    else if (inlineMoreMq.addListener) inlineMoreMq.addListener(onInlineChange);
  }

  function openAbout() {
    closeMore(false);
    about.hidden = false;
    aboutBtn.setAttribute('aria-expanded', 'true');
    updateAbout();
    // A wrapped action row can leave a horizontal scroll offset behind from a
    // previous open. Always land at the top-left of the card.
    if (aboutCard) { aboutCard.scrollLeft = 0; aboutCard.scrollTop = 0; }
    aboutClose.focus();
  }

  function closeAbout() {
    about.hidden = true;
    aboutBtn.setAttribute('aria-expanded', 'false');
    aboutBtn.focus();
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound;
    soundBtn.textContent = state.settings.sound ? 'Sound on' : 'Sound off';
    soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    if (state.settings.sound) tone(392, 0.14, 'sine', 0.05);
    save();
  }

  function updateGhostToggle() {
    if (!ghostToggle) return;
    var on = !!(state.settings && state.settings.ghosts !== false);
    ghostToggle.textContent = on ? 'Motif ghosts: on' : 'Motif ghosts: off';
    ghostToggle.setAttribute('aria-pressed', String(on));
  }

  function toggleGhost() {
    if (!state.settings) state.settings = { sound: true, ghosts: true };
    state.settings.ghosts = !(state.settings.ghosts !== false);
    track('game:ghost', state.settings.ghosts === false ? 'off' : 'on');
    if (localState && localState.settings) localState.settings.ghosts = state.settings.ghosts;
    updateGhostToggle();
    if (state.settings.ghosts === false) {
      clearGhost();
    } else {
      renderGhost();
    }
    announce(state.settings.ghosts === false ? 'Motif ghosts off.' : 'Motif ghosts on.');
    save();
  }
  /* ----------------------------------------------------------------- wiring */

  function cancelStroke() {
    if (!stroke) return;
    var pts = stroke.pts;
    try {
      if (activePointer !== null && ink.releasePointerCapture) ink.releasePointerCapture(activePointer);
    } catch (err) { /* capture may already be gone */ }
    abandon(pts, 'The stroke was let go.');
  }

  // The card is the drawing surface: touching it dismisses the popover at
  // once so no panel can sit over a stroke while the player is looking at it.
  ink.addEventListener('pointerdown', function () { if (moreIsOpen()) closeMore(false); });
  ink.addEventListener('pointerdown', onDown);
  ink.addEventListener('pointermove', onMove);
  ink.addEventListener('pointerup', onUp);
  ink.addEventListener('pointercancel', onCancel);
  ink.addEventListener('lostpointercapture', onCancel);
  ink.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  undoBtn.addEventListener('click', undo);
  saveBtn.addEventListener('click', saveSvg);
  if (shareBtn) shareBtn.addEventListener('click', shareSheet);
  soundBtn.addEventListener('click', toggleSound);
  clearBtn.addEventListener('click', clearSheet);
  aboutBtn.addEventListener('click', function () {
    if (about.hidden) openAbout(); else closeAbout();
  });
  aboutClose.addEventListener('click', closeAbout);
  about.addEventListener('click', function (e) { if (e.target === about) closeAbout(); });

  if (moreBtn) {
    moreBtn.addEventListener('click', function () {
      if (moreIsOpen()) closeMore();
      else openMore();
    });
  }
  if (morePanel) {
    morePanel.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); closeMore(); }
    });
  }
  // The Dismiss button is created with the error, so listen on the parent.
  // Nothing is focused on appearance: a pointer may still be held when an
  // error lands, and stealing focus would break the next stroke.
  [feedbackEl, toastEl].forEach(function (host) {
    if (!host) return;
    host.addEventListener('click', function (e) {
      if (e.target && e.target.classList && e.target.classList.contains('feedback-dismiss')) clearFeedback();
    });
  });

  document.addEventListener('click', function (e) {
    if (!moreIsOpen()) return;
    if (morePanel.contains(e.target) || moreBtn.contains(e.target)) return;
    closeMore(false);
  });

  window.addEventListener('resize', function () { if (moreIsOpen()) syncMoreFit(); });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (moreIsOpen()) { closeMore(); return; }
      if (replayActive) { stopReplay(); return; }
      if (!about.hidden) { closeAbout(); return; }
      if (errorVisible) { clearFeedback(); return; }
      if (stroke) { cancelStroke(); }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && (e.key === 'z' || e.key === 'Z') && about.hidden) {
      e.preventDefault();
      undo();
    }
    if (!e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'v' || e.key === 'V') && about.hidden) {
      var ae = document.activeElement;
      if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable)) return;
      if (ae && about.contains(ae)) return;
      e.preventDefault();
      toggleView();
    }
  });

  // Keep Tab inside whichever dialog owns focus. A separate listener so the
  // Escape/undo/view paths above keep their existing early returns untouched.
  document.addEventListener('keydown', function (e) {
    if (!about.hidden && aboutCard) trapTab(aboutCard, e);
    else if (!moreIsInline() && moreIsOpen() && morePanel) trapTab(morePanel, e);
  });

  document.addEventListener('site-theme-change', function () {
    sizeInk(inkCss || L.s);
    refreshInkColor();
    ctx.strokeStyle = inkColor;
    if (stroke && !busy) paintStroke(stroke.pts, null, true);
  });

  if (forcedMq) {
    var onForcedColorsChange = function () {
      refreshInkColor();
      ctx.strokeStyle = inkColor;
      if (stroke && !busy) paintStroke(stroke.pts, null, true);
    };
    if (forcedMq.addEventListener) forcedMq.addEventListener('change', onForcedColorsChange);
    else if (forcedMq.addListener) forcedMq.addListener(onForcedColorsChange);
  }

  if (reducedMq) {
    var onReducedChange = function (e) {
      reduced = !!e.matches;
    };
    if (reducedMq.addEventListener) reducedMq.addEventListener('change', onReducedChange);
    else if (reducedMq.addListener) reducedMq.addListener(onReducedChange);
  }

  window.addEventListener('scroll', function () {
    refreshInkRect();
  }, true);

  if (wrap) {
    wrap.addEventListener('scroll', function () {
      rememberView();
    });
  }

  window.addEventListener('hashchange', function () {
    syncFromHash();
  });

  function flushOnHide() {
    if (stroke) cancelStroke();
    state.lastSeen = Date.now();
    if (!closeSent) { closeSent = true; track('game:close', sessionLoopsClosed); }
    // Flush the save; save() re-reads storage and merges a newer stored
    // sheet first, so hiding this tab cannot clobber the other tab's loops.
    saveDirty = true;
    flushSave();
  }

  // Two tabs, one sheet: when another tab saves and this tab is idle (no
  // stroke in progress), adopt/merge the stored loops and re-render so
  // both tabs converge (mergeLoops keeps any unsaved local loop through
  // the baseline diff). Mid-stroke we skip; the next save merges instead.
  window.addEventListener('storage', function (e) {
    if (sharedMode || replayActive || stroke || busy) return;
    if (e.key !== null && e.key !== STORE_KEY) return;
    var stored = readStoredSheet();
    if (!stored) return;
    var sigBefore = loopsSig(state.loops);
    state.loops = mergeLoops(stored.loops);
    if (stored.savedAt > sheetStamp) sheetStamp = stored.savedAt;
    baselineLoops = state.loops.slice();
    if (loopsSig(state.loops) !== sigBefore) rerenderAfterMerge();
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) flushOnHide();
  });
  window.addEventListener('pagehide', flushOnHide);

  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      var hadStroke = stroke ? stroke.pts.slice() : null;
      if (busy) {
        // A resize moves the canvas; stop any fade/retract so it cannot paint
        // over the new cell.
        bumpAnim();
        busy = false;
      }
      if (layout()) {
        renderScene();
        placeInk();
        if (hadStroke && stroke) {
          paintStroke(stroke.pts, null, true);
        } else {
          renderGhost();
        }
      } else {
        refreshInkRect();
      }
    }, 160);
  });
  /* ------------------------------------------------------------------ boot */

  function boot() {
    DOTS = state.grid || 3;
    applyViewAttr();
    if (!layout()) return;
    renderScene();
    placeInk();
    if (!document.getElementById('sheet-info')) {
      var aboutCard = document.querySelector('.about-card');
      if (aboutCard) {
        var si = document.createElement('p');
        si.id = 'sheet-info';
        si.className = 'about-fine';
        aboutCard.insertBefore(si, aboutCard.querySelector('.about-actions'));
      }
    }
    var aboutStats = document.querySelector('.about-stats');
    if (aboutStats && !document.getElementById('st-fit')) {
      var fitDiv = document.createElement('div');
      fitDiv.innerHTML = '<dt>Average fit</dt><dd id="st-fit">\u2014</dd>';
      aboutStats.appendChild(fitDiv);
    }
    updateAbout();
    if (droppedOnLoad > 0 && !loadMessage) {
      loadMessage = droppedOnLoad + ' saved loops were unreadable and were dropped.';
    }
    if (loadMessage) { announce(loadMessage); refreshNote(); }
    else if (storageBroken) announce(REFUSED_MSG);
    soundBtn.textContent = state.settings.sound ? 'Sound on' : 'Sound off';
    soundBtn.setAttribute('aria-pressed', String(state.settings.sound));
    updateGhostToggle();
    saveBtn.disabled = state.loops.length === 0;
    syncShareBtn();
    syncHint();
    if (state.loops.length) { restoreView(); markResume(); track('game:resume', state.loops.length); }
    syncFromHash();
    renderGhost();
    if (!exportPngBtn) {
      exportPngBtn = document.createElement('button');
      exportPngBtn.type = 'button';
      exportPngBtn.className = 'pill';
      exportPngBtn.id = 'export-png';
      exportPngBtn.dataset.e = 'pulli:png';
      exportPngBtn.textContent = 'Save PNG';
      exportPngBtn.addEventListener('click', savePng);
      var actions = morePanel || about.querySelector('.about-actions');
      if (actions) {
        if (clearBtn && clearBtn.parentNode === actions) actions.insertBefore(exportPngBtn, clearBtn);
        else actions.appendChild(exportPngBtn);
      }
    }
    if (!document.getElementById('ghost-toggle')) {
      ghostToggle = document.createElement('button');
      ghostToggle.type = 'button';
      ghostToggle.className = 'pill';
      ghostToggle.id = 'ghost-toggle';
      ghostToggle.dataset.e = 'pulli:ghost';
      ghostToggle.textContent = (state.settings && state.settings.ghosts === false) ? 'Motif ghosts: off' : 'Motif ghosts: on';
      ghostToggle.setAttribute('aria-pressed', String(!(state.settings && state.settings.ghosts === false)));
      ghostToggle.addEventListener('click', toggleGhost);
      var actionsG = morePanel || about.querySelector('.about-actions');
      if (actionsG) {
        // The ghost toggle is deliberately the first item in the More panel.
        if (actionsG.firstElementChild) actionsG.insertBefore(ghostToggle, actionsG.firstElementChild);
        else actionsG.appendChild(ghostToggle);
      }
      updateGhostToggle();
    }
    if (!document.getElementById('view-toggle')) {
      viewToggle = document.createElement('button');
      viewToggle.type = 'button';
      viewToggle.className = 'pill';
      viewToggle.id = 'view-toggle';
      viewToggle.dataset.e = 'pulli:view';
      viewToggle.setAttribute('aria-keyshortcuts', 'v');
      viewToggle.addEventListener('click', toggleView);
      var barInnerV = document.querySelector('.pulli-bar-inner');
      var aboutBtnV = document.getElementById('about-btn');
      if (barInnerV && aboutBtnV && aboutBtnV.parentNode === barInnerV) {
        barInnerV.insertBefore(viewToggle, aboutBtnV);
      } else if (barInnerV) {
        barInnerV.appendChild(viewToggle);
      }
      updateViewToggle();
    }
    if (!document.getElementById('new-sheet')) {
      var newSheetBtn = document.createElement('button');
      newSheetBtn.type = 'button';
      newSheetBtn.className = 'pill';
      newSheetBtn.id = 'new-sheet';
      newSheetBtn.dataset.e = 'pulli:newsheet';
      newSheetBtn.textContent = 'Start a new sheet';
      newSheetBtn.addEventListener('click', startNewSheet);
      var actionsNS = morePanel || about.querySelector('.about-actions');
      if (actionsNS) {
        if (clearBtn && clearBtn.parentNode === actionsNS) actionsNS.insertBefore(newSheetBtn, clearBtn);
        else actionsNS.appendChild(newSheetBtn);
      }
    }
    if (!document.getElementById('replay-btn')) {
      var replayBtn = document.createElement('button');
      replayBtn.type = 'button';
      replayBtn.className = 'pill';
      replayBtn.id = 'replay-btn';
      replayBtn.dataset.e = 'pulli:replay';
      replayBtn.textContent = 'Replay the sheet';
      replayBtn.addEventListener('click', function () {
        if (replayActive) stopReplay();
        else startReplay();
      });
      var actions2 = morePanel || about.querySelector('.about-actions');
      if (actions2) {
        if (clearBtn && clearBtn.parentNode === actions2) actions2.insertBefore(replayBtn, clearBtn);
        else actions2.appendChild(replayBtn);
      }
    }
  }

  // keys.js injects its Keyboard pill after this script boots. Fold it into
  // the More panel once the page is ready so the phone bar keeps only the four
  // primary pills. Its id, data-e and listener all survive the move.
  window.addEventListener('load', function () {
    var keysBtn = document.getElementById('keys-toggle');
    if (!keysBtn || !morePanel || keysBtn.parentNode === morePanel) return;
    if (clearBtn && clearBtn.parentNode === morePanel) morePanel.insertBefore(keysBtn, clearBtn);
    else morePanel.appendChild(keysBtn);
    // Keyboard drawing needs a stationary card. Dismiss the popover (without
    // stealing focus from keys.js) as keyboard mode opens.
    keysBtn.addEventListener('click', function () { if (moreIsOpen()) closeMore(false); });
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
