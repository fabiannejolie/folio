import { execSync } from 'node:child_process';

const env = { ...process.env, JAVA_HOME: 'D:\\Android\\jdk-21.0.13.1+2', ANDROID_HOME: 'D:\\Android\\sdk', GRADLE_USER_HOME: 'D:\\Android\\gradle' };
execSync('.\\gradlew.bat assembleDebug --console=plain', { cwd: 'android', stdio: 'inherit', env });
