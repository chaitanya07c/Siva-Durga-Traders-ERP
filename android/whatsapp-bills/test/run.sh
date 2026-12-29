#!/bin/bash
# Tests the app on a simulated Android. Run build.sh first. Usage: test/run.sh <folder with name.link and name.pdf>
set -e
LINKS=$(realpath "$1"); cd "$(dirname "$0")/.."
OUT=build/test; mkdir -p $OUT/classes/com/android/tools $OUT/deps
[ -f $OUT/cp.txt ] || mvn -q -B -f test/pom.xml dependency:build-classpath -Dmdep.outputFile="$PWD/$OUT/cp.txt"
unset _JAVA_OPTIONS JAVA_TOOL_OPTIONS
CP=$(cat $OUT/cp.txt); cp $(tr ':' '\n' < $OUT/cp.txt | grep android-all) $OUT/deps/
printf "android_merged_manifest=$PWD/AndroidManifest.xml\nandroid_merged_resources=$PWD/res\nandroid_merged_assets=$PWD/build/test\nandroid_custom_package=in.sivadurgatraders.bills\n" > $OUT/classes/com/android/tools/test_config.properties
J8=/usr/lib/jvm/java-8-openjdk-amd64/bin
$J8/javac -nowarn -encoding UTF-8 -cp "$CP" -d $OUT/classes $(find src build/gen test -name '*.java')
$J8/java -Dlinks="$LINKS" -Drobolectric.offline=true -Drobolectric.dependency.dir=$PWD/$OUT/deps -cp "$OUT/classes:$CP" org.junit.runner.JUnitCore in.sivadurgatraders.bills.BillsTest
