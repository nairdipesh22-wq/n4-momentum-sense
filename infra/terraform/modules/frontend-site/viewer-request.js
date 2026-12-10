// CloudFront viewer-request function (cloudfront-js-2.0).
// 1. Basic auth for the whole site, API included.
// 2. React routes (no file extension, not an API path) are served index.html.
var EXPECTED = '${expected}';
var API_PREFIXES = ${api_prefixes};

function handler(event) {
  var request = event.request;
  if (EXPECTED) {
    var header = request.headers.authorization;
    if (!header || header.value !== EXPECTED) {
      return {
        statusCode: 401,
        statusDescription: 'Unauthorized',
        headers: { 'www-authenticate': { value: 'Basic realm="Momentum Sense", charset="UTF-8"' } }
      };
    }
  }
  var uri = request.uri;
  for (var i = 0; i < API_PREFIXES.length; i++) {
    if (uri === API_PREFIXES[i] || uri.indexOf(API_PREFIXES[i] + '/') === 0) return request;
  }
  var last = uri.substring(uri.lastIndexOf('/') + 1);
  if (last.indexOf('.') === -1) request.uri = '/index.html';
  return request;
}
