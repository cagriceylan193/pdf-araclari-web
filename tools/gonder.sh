#!/bin/sh
# Bulunulan dalı origin'e gönderir; ağ hatasında birkaç kez dener.
dal=$(git branch --show-current)
[ "$dal" = main ] && { echo "main'e gönderilmez"; exit 1; }
for i in 1 2 3 4; do
  git push -u origin "$dal" && exit 0
  sleep $((i * 10))
done
echo "gönderilemedi; commit yerelde duruyor"; exit 0
