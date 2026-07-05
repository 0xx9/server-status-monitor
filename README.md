# server-status-monitor

Lightweight dashboard that shows what's going on with your server — CPU, RAM, disk, network, uptime, process count. Refreshes every 5 seconds.

Nothing fancy, just a single HTML page backed by a small Express server.

## Run it

```bash
npm install
npm start
```

Default port is 3000. Open:

```
http://YOUR_IP:3000/admin/status-1293123
```

Change the path in `server.js` if you want something less guessable.

## What you get

- Hostname, OS, kernel, architecture
- CPU usage + load average
- Memory breakdown
- All mounted disks (`df` output)
- Network traffic per interface
- Process counts

## Notes

There's no auth built in — the weird URL path is the only "protection". For anything exposed to the internet, put it behind nginx with basic auth or IP whitelist.

Works fine behind PM2:

```bash
pm2 start server.js --name server-monitor
```
