// www.hgdesk.kr/api/… 를 공유 서버(server/room.js)로 넘긴다
export const onRequest = ({ request, env }) => env.ROOMS.fetch(request)
