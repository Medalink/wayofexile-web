#!/bin/sh
# Configures the read-only wayofexile-logs SSH user forced to /usr/local/sbin/wayofexile-log-stream.
set -eu
cd /srv/wayofexile-web

id wayofexile-logs > /dev/null 2>&1 || sudo useradd --no-create-home --home-dir /home/wayofexile-logs --shell /bin/sh --comment 'wayofexile error watch' wayofexile-logs
sudo install -d -o root -g root -m 755 /home/wayofexile-logs /home/wayofexile-logs/.ssh
sudo install -o root -g root -m 755 deploy/log-stream.sh /usr/local/sbin/wayofexile-log-stream

pub=$(tr -d '\r\n' < deploy/log-stream.pub)
case $pub in ssh-ed25519\ *) ;; *) echo "server: deploy/log-stream.pub is not an ssh-ed25519 public key" >&2; exit 1 ;; esac
printf 'restrict,command="sudo -n /usr/local/sbin/wayofexile-log-stream" %s\n' "$pub" | sudo install -o root -g root -m 644 /dev/stdin /home/wayofexile-logs/.ssh/authorized_keys

tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
printf 'Defaults:wayofexile-logs !use_pty\nwayofexile-logs ALL=(root) NOPASSWD: /usr/local/sbin/wayofexile-log-stream\n' > "$tmp"
sudo visudo -cf "$tmp" > /dev/null
sudo install -o root -g root -m 440 "$tmp" /etc/sudoers.d/wayofexile-logs

conf=/etc/ssh/sshd_config.d/20-wayofexile-logs.conf
printf 'AllowUsers wayofexile-logs\n' > "$tmp"
if ! sudo cmp -s "$tmp" "$conf"; then
  sudo install -o root -g root -m 644 "$tmp" "$conf"
  if ! sudo sshd -t || ! sudo sshd -T | grep -i '^allowusers ' | grep -iq 'wayofexile-logs' || ! sudo sshd -T | grep -i '^allowusers ' | grep -iqw 'ops'; then
    sudo rm -f "$conf"
    echo "server: sshd would not allow both ops and wayofexile-logs; nothing changed" >&2
    exit 1
  fi
  sudo systemctl reload ssh
fi
echo "server: wayofexile-logs may run /usr/local/sbin/wayofexile-log-stream and nothing else"
