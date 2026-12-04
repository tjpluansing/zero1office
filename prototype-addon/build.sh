#!/bin/sh
# Builds the main zero1office page: the original page, byte for byte, with the add-on appended.
# Usage: prototype-addon/build.sh <original.html> <out.html>
set -e
D=$(dirname "$0")
cp "$1" "$2"
{
  printf '\n<style>\n'; cat "$D/addon.css"; printf '</style>\n'
  printf '<script type="text/plain" id="z1LiveSrc">\n'; cat "$D/../public/office/live.js"; printf '</script>\n'
  printf '<script>\n'; cat "$D/addon.js"; printf '</script>\n'
  printf '<script>\n'; cat "$D/propgen.js"; printf '</script>\n'
  printf '<script>\n'; cat "$D/pgsetup.js"; printf '</script>\n'
  printf '<script>\n'; cat "$D/extras.js"; printf '</script>\n'
  printf "<script>\n"; cat "$D/files.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/chatplus.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/chatai.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/healthlive.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/gcal.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/companies.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/usdspend.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/receipts.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/reports.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/renewals.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/licenses.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/lists.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/hiring.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/followups.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/finderlive.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/hr.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/users.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/navcollapse.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/agentlive.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/aibrain.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/kara.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/proplog.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/kb.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/clientstats.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/motion.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/popfull.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/agentmgr.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/navgroups.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/mobile.js"; printf "</script>\n"
  printf "<script>\n"; cat "$D/hostedhealth.js"; printf "</script>\n"
} >> "$2"
