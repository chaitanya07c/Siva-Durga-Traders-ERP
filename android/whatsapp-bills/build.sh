#!/bin/bash
# Builds public/whatsapp-bills.apk on Ubuntu 24.04.
# Needs: apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-8-jdk-headless
# KEY_DIR holds app.keystore and password.txt. They are not in this repository. Phones accept an
# update only when it is signed with the same key. Raise versionCode in AndroidManifest.xml first.
set -e
cd "$(dirname "$0")"; unset _JAVA_OPTIONS JAVA_TOOL_OPTIONS
: "${KEY_DIR:?Set KEY_DIR to the folder with app.keystore and password.txt}"
SDK=/usr/lib/android-sdk/platforms/android-23/android.jar
export JAVA_HOME=/usr/lib/jvm/java-8-openjdk-amd64
rm -rf build; mkdir -p build/classes build/gen
aapt package -f -m -J build/gen -M AndroidManifest.xml -S res -I $SDK -0 arsc -F build/unaligned.apk
$JAVA_HOME/bin/javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath $SDK -d build/classes $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=24 --output=build/classes.dex build/classes
(cd build && aapt add unaligned.apk classes.dex >/dev/null)
zipalign -p -f 4 build/unaligned.apk build/aligned.apk
apksigner sign --ks "$KEY_DIR/app.keystore" --ks-pass "file:$KEY_DIR/password.txt" --out ../../public/whatsapp-bills.apk build/aligned.apk
rm -f ../../public/whatsapp-bills.apk.idsig
apksigner verify --print-certs ../../public/whatsapp-bills.apk
