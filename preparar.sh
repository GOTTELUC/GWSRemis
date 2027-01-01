set -e
sed -i 's/minSdkVersion = .*/minSdkVersion = 26/' android/variables.gradle
# sin copia automática: así la licencia no viaja a otro teléfono
sed -i 's/android:allowBackup="true"/android:allowBackup="false"/' android/app/src/main/AndroidManifest.xml
sed -i "s/versionCode 1$/versionCode ${GITHUB_RUN_NUMBER:-1}/" android/app/build.gradle
