export default {
  fetch(request) {
    const url = new URL(request.url);
    url.protocol = 'https:';
    url.hostname = 'glorystarwearing.com';
    return Response.redirect(url.href, 308);
  },
};
