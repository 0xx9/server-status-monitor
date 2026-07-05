const express = require('express');
const os = require('os');
const { exec } = require('child_process');
const { promisify } = require('util');
const path = require('path');
const fs = require('fs');

const execAsync = promisify(exec);
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.static('public'));

app.get('/admin/status-1293123', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'status.html'));
});

async function getCPUUsage() {
  try {
    // Get 2 samples with 0.5s delay for accurate CPU reading
    const { stdout } = await execAsync("top -bn2 -d 0.5 | grep '^%Cpu' | tail -1 | awk '{us=$2; sy=$4; print us+sy}'");
    return parseFloat(stdout.trim()) || 0;
  } catch (error) {
    return 0;
  }
}

async function getDiskInfo() {
  try {
    const { stdout } = await execAsync("df -h | grep -E '^/dev/' | awk '{print $1,$2,$3,$4,$5,$6}'");
    const lines = stdout.trim().split('\n');
    return lines.map(line => {
      const parts = line.split(/\s+/);
      return {
        fs: parts[0],
        type: 'ext4',
        size: parts[1],
        used: parts[2],
        available: parts[3],
        usagePercent: parts[4],
        mount: parts[5]
      };
    });
  } catch (error) {
    return [];
  }
}

async function getNetworkInfo() {
  try {
    const { stdout } = await execAsync("cat /proc/net/dev | tail -n +3");
    const lines = stdout.trim().split('\n');
    return lines.map(line => {
      const parts = line.trim().split(/\s+/);
      const iface = parts[0].replace(':', '');
      return {
        interface: iface,
        rx: formatBytes(parseInt(parts[1]) || 0),
        tx: formatBytes(parseInt(parts[9]) || 0),
        rxSec: '0 B/s',
        txSec: '0 B/s'
      };
    }).filter(n => n.interface !== 'lo');
  } catch (error) {
    return [];
  }
}

async function getProcessInfo() {
  try {
    const { stdout: total } = await execAsync("ps aux | wc -l");
    const { stdout: running } = await execAsync("ps aux | grep -c ' R '");
    const { stdout: sleeping } = await execAsync("ps aux | grep -c ' S '");
    
    return {
      total: parseInt(total.trim()) - 1,
      running: parseInt(running.trim()) || 0,
      sleeping: parseInt(sleeping.trim()) || 0,
      blocked: 0
    };
  } catch (error) {
    return { total: 0, running: 0, sleeping: 0, blocked: 0 };
  }
}

async function getTopProcesses() {
  try {
    const { stdout } = await execAsync("ps aux --sort=-%cpu | head -n 11 | tail -n 10");
    const lines = stdout.trim().split('\n');
    return lines.map(line => {
      const parts = line.trim().split(/\s+/);
      return {
        user: parts[0],
        pid: parts[1],
        cpu: parts[2] + '%',
        mem: parts[3] + '%',
        command: parts.slice(10).join(' ').substring(0, 60)
      };
    });
  } catch (error) {
    return [];
  }
}

async function getOSInfo() {
  try {
    const { stdout: distro } = await execAsync("lsb_release -d 2>/dev/null | cut -f2 || cat /etc/os-release | grep PRETTY_NAME | cut -d'\"' -f2");
    const { stdout: kernel } = await execAsync("uname -r");
    
    return {
      type: distro.trim() || os.type(),
      release: os.release(),
      kernel: kernel.trim()
    };
  } catch (error) {
    return {
      type: os.type(),
      release: os.release(),
      kernel: os.release()
    };
  }
}

async function getCPUInfo() {
  try {
    const cpuInfo = os.cpus()[0];
    return {
      model: cpuInfo.model,
      cores: os.cpus().length,
      speed: (cpuInfo.speed / 1000).toFixed(2) + ' GHz'
    };
  } catch (error) {
    return {
      model: 'Unknown',
      cores: 1,
      speed: '0 GHz'
    };
  }
}

app.get('/api/status', async (req, res) => {
  try {
    const uptime = os.uptime();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;

    const [cpuUsage, diskInfo, networkInfo, processInfo, osInfo, cpuInfo, topProcesses] = await Promise.all([
      getCPUUsage(),
      getDiskInfo(),
      getNetworkInfo(),
      getProcessInfo(),
      getOSInfo(),
      getCPUInfo(),
      getTopProcesses()
    ]);

    const status = {
      timestamp: new Date().toISOString(),
      server: {
        hostname: os.hostname(),
        platform: os.platform(),
        arch: os.arch(),
        uptime: {
          seconds: uptime,
          formatted: formatUptime(uptime)
        },
        os: osInfo
      },
      cpu: {
        model: cpuInfo.model,
        cores: cpuInfo.cores,
        speed: cpuInfo.speed,
        currentLoad: cpuUsage.toFixed(2) + '%',
        loadAverage: os.loadavg()
      },
      memory: {
        total: formatBytes(totalMem),
        used: formatBytes(usedMem),
        free: formatBytes(freeMem),
        usagePercent: ((usedMem / totalMem) * 100).toFixed(2) + '%'
      },
      disk: diskInfo,
      network: networkInfo,
      processes: processInfo,
      topProcesses: topProcesses
    };

    res.json(status);
  } catch (error) {
    console.error('Error fetching system info:', error);
    res.status(500).json({ error: 'Failed to fetch system information' });
  }
});

function formatBytes(bytes) {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatUptime(seconds) {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  let result = [];
  if (days > 0) result.push(`${days}d`);
  if (hours > 0) result.push(`${hours}h`);
  if (minutes > 0) result.push(`${minutes}m`);
  if (secs > 0 || result.length === 0) result.push(`${secs}s`);
  
  return result.join(' ');
}

app.listen(PORT, () => {
  console.log(`Server status monitor running on port ${PORT}`);
  console.log(`Access the status page at: http://localhost:${PORT}/admin/status-1293123`);
});
