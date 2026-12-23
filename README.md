# szShare

두 컴퓨터가 파일과 폴더를 직접 주고받는 Electron 앱입니다. 받기 코드 하나로 로컬 TCP와 인터넷 WebRTC 중 먼저 인증을 마친 연결을 사용합니다.

## Windows용 다운로드

[Microsoft Store에서 szShare 찾기](https://apps.microsoft.com/search?query=szShare)

Windows에서는 Microsoft Store에서 `szShare`를 검색한 뒤 게시자가 **dev-zerosky**인 앱을 선택해 설치하세요. 스토어에서 설치하면 별도로 Node.js를 설치할 필요가 없으며, 업데이트는 Microsoft Store 설정을 따릅니다.

![szShare 첫 화면 미리보기](docs/ko-KR/home.png)

처음 실행하면 Windows 기본 설정 언어 목록에서 지원하는 첫 언어를 사용합니다. 일치하는 언어가 없으면 영어로 표시합니다. 왼쪽 아래 지구본 메뉴에서 한국어, 영어, 일본어, 중국어 간체 중 하나를 선택하면 다음 실행에도 선택한 언어를 사용합니다.

## 소스에서 실행하기

Node.js 24와 npm이 있는 Windows에서 `szShare.cmd`를 더블클릭하세요. 처음에는 설치 파일을 내려받을 수 있도록 인터넷 연결이 필요합니다. 터미널에서는 다음 명령으로 실행할 수 있습니다.

```powershell
npm.cmd install
npm.cmd start
```

GitHub Releases를 통한 설치 파일 배포는 종료했습니다. 소스에서 빌드한 앱은 새 버전을 확인하거나 다운로드하지 않습니다.

## 빌드 환경 준비

Windows에 Node.js 24, npm, .NET SDK 10이 설치된 상태에서 인터넷이 되는 터미널로 프로젝트 루트에서 다음 준비 명령을 한 번 실행합니다.

```powershell
.\scripts\prepare-windows.cmd
```

`.build/prepare.log` 끝에 `Ready.`가 나타나면 준비가 끝납니다. 이 프로젝트는 npm CLI, Velopack CLI, 아키텍처별 Electron 배포 파일을 `.build`에 두고 앱의 의존성을 `node_modules`에 설치합니다. 두 폴더는 Git에 포함하지 않습니다. 새로 복제했거나 도구 버전이나 의존성이 바뀌면 다시 준비합니다. 버전이 고정된 상태에서 테스트와 설치 파일 생성은 아래 명령으로 수행할 수 있습니다.

```powershell
node --test --test-isolation=none test/*.test.js
npm.cmd run test:ipc
node scripts/build.mjs
node scripts/check-release.cjs
```

`Releases/<버전>/szShare-Setup.exe`가 배포용 통합 설치 프로그램입니다. Windows의 .NET Framework C# 컴파일러로 생성합니다. 하위 폴더 `win-x64`와 `win-arm64`는 Velopack 빌드 중간 산출물입니다. 한 아키텍처만 지정해 빌드하면 통합 설치 파일은 생성되지 않습니다. 검증 명령은 두 설치 파일의 해시와 시스템 종류 감지를 확인합니다. 실제 앱을 설치하거나 재시작하지 않습니다.

## Microsoft Store 패키지

Windows SDK의 `MakeAppx.exe`와 위에서 준비한 Electron 빌드 환경을 사용합니다. 스토어판에서는 Velopack을 제외하며 업데이트는 Microsoft Store가 관리합니다.

1. 제품 예약 전에는 `npm.cmd run package:store -- --preview`로 임시 ID를 사용한 번들을 만들 수 있습니다. `dist/store/preview`의 파일은 제출용으로 사용할 수 없습니다.
2. [Partner Center의 제품 ID](https://learn.microsoft.com/windows/apps/publish/view-app-identity-details)에서 아래 세 값을 복사하고, 앱의 예약 이름을 `DisplayName`에 입력합니다. 프로젝트 루트에 UTF-8로 `store.identity.json`을 저장하세요. 이 파일은 Git에서 제외됩니다.

   ```json
   {
     "Name": "",
     "Publisher": "",
     "PublisherDisplayName": "",
     "DisplayName": "szShare"
   }
   ```

   `Name`은 Package/Identity/Name, `Publisher`는 CN=을 포함한 Package/Identity/Publisher, `PublisherDisplayName`은 Package/Properties/PublisherDisplayName입니다. 앱의 Store ID나 패키지 제품군 이름과 구분하세요.

3. `npm.cmd run package:store`를 실행하면 `package.json`의 앱 버전에 `.0`을 붙여 패키지와 번들 버전을 자동으로 정합니다. 예를 들어 앱 `1.0.5`는 스토어에서 `1.0.5.0`입니다. 다음 패치 버전으로 올릴 때는 `npm.cmd version patch --no-git-tag-version`으로 앱 버전과 잠금 파일을 함께 갱신할 수 있습니다.
4. `dist/store/submission/<버전>/szShare-<버전>.msixbundle` 하나에 x64와 ARM64가 포함됩니다. [제출 전 검사 목록](https://learn.microsoft.com/windows/apps/publish/store-readiness-checklist)에 따라 앱 인증 키트, 개인정보처리방침 URL, 스토어 등록 정보와 심사 메모를 준비하세요. 스토어에서 배포 서명을 처리합니다.

심사 메모에는 `runFullTrust`를 사용하는 이유를 안내하세요. szShare는 Electron 데스크톱 앱이며 사용자가 선택한 파일과 폴더를 읽고 지정한 저장 위치에 파일을 씁니다. 두 기기를 TCP 또는 WebRTC로 직접 연결하므로 전송 테스트에는 Windows 기기 두 대가 필요합니다.

## 파일 보내기와 받기

1. 두 기기에서 앱을 실행합니다.
2. 보내는 쪽에서 **파일 보내기**를 누르고 파일이나 폴더를 놓습니다. 네트워크 설정은 필요하지 않습니다.
3. **코드 복사**를 눌러 받을 사람에게만 전달합니다. 코드는 10분 안에 한 번 연결할 수 있습니다. 전송이 끝날 때까지 원본을 변경하지 말고 앱을 열어 두세요.
4. 받는 쪽에서 **파일 받기**를 누르고 저장 위치를 확인합니다. `Ctrl+V` 또는 **붙여넣기**로 코드를 입력하면 바로 받기 시작합니다. 신뢰하는 사람에게 받은 코드만 사용하세요.
5. 완료되면 **저장 폴더 열기**를 누릅니다. 기본 위치는 다운로드 폴더이며, 전송마다 `szShare-xxxxxx` 폴더를 새로 만듭니다. 원본의 하위 폴더와 빈 폴더를 유지합니다.

## 자동 연결

![파일 보내기](docs/ko-KR/send.png)

- 통합 코드(`SZ3-`)를 사용하려면 양쪽 모두 통합 기능이 있는 버전을 사용하세요. 새 버전은 v0.0.1의 로컬(`SZ1-`) 및 인터넷(`SZ2-`) 코드도 받을 수 있습니다. 로컬 연결이 가능한 코드에는 보내는 컴퓨터의 사설 IPv4 주소와 임시 포트가 포함됩니다.
- 통합 코드의 주소가 직접 연결된 서브넷에 있으면 로컬 TCP와 인터넷 WebRTC 연결을 동시에 시도합니다. 먼저 인증에 성공한 한 경로로만 파일을 보내며 다른 연결은 닫습니다. 다른 서브넷에서는 WebRTC만 시도합니다. 전송 도중 끊기면 자동으로 다시 저장하지 않습니다.
- 코드를 만들 때 인터넷 연결도 준비하므로 로컬 전송 시에도 연결 정보 서비스에 접속을 시도합니다. 서비스가 응답하지 않으면 로컬 전송이 가능한 경우 같은 네트워크에서만 사용할 수 있다고 안내합니다. 로컬 수신 대기 포트를 열 수 없으면 인터넷 연결만 준비합니다.
- 인터넷 모드는 [ntfy.sh](https://docs.ntfy.sh/subscribe/api/)로 암호화된 WebRTC 연결 정보만 교환합니다. 앱은 [메시지 캐시와 Firebase 전달을 끄는 옵션](https://docs.ntfy.sh/publish/#message-caching)을 요청합니다. 코드 자체와 복호화 키는 서비스로 보내지 않습니다.
- Google과 Cloudflare의 STUN 서버를 이용해 외부에서 보이는 IP와 포트를 확인합니다. 외부 서비스는 접속 IP와 접속 시각을 알 수 있고, 상대방도 연결에 사용되는 IP를 알 수 있습니다.
- 두 기기 간 직접 연결을 확인한 뒤 파일 목록과 내용을 전송합니다. 파일명, 크기, 폴더 구조와 파일 본문은 암호화 여부와 관계없이 외부 서버로 보내지 않습니다. TURN 서버를 설정하지 않으며 중계 경로가 감지되거나 직접 연결을 확인할 수 없으면 전송을 중단합니다.
- 직접 통신이 제한되는 공유기, 통신사 NAT, 방화벽, UDP 차단 환경에서는 인터넷에 연결되어 있어도 전송이 실패할 수 있습니다. 양쪽 기기를 직접 연결 가능한 네트워크로 바꾸고 새 코드로 다시 시도하세요.

## 로컬 전송 및 공통 제한 사항

- 사설 주소가 없으면 로컬 TCP 연결은 같은 기기에서만 가능합니다. Windows 방화벽이 개인 네트워크에서 앱 연결을 허용하는지 확인하세요.
- 코드를 아는 사람이 파일을 받을 수 있습니다. 파일 목록과 내용은 AES-256-GCM으로 암호화하며 파일을 256 KiB씩 처리합니다.
- 심볼릭 링크, 특수 파일, Windows에서 사용할 수 없는 이름은 지원하지 않습니다. 한 번에 최대 10만 항목, 파일 목록 크기 16 MiB까지 지원합니다. 취소하거나 실패하면 새 코드로 다시 시작합니다.

## 테스트

`npm.cmd run test:ipc`는 숨겨진 Electron 창 두 개로 실제 WebRTC 데이터와 수신 확인을 주고받으며 메인 프로세스의 메시지 전달을 검증합니다. 외부 연결 서비스나 STUN 서버는 사용하지 않습니다.

`npm.cmd test`는 Electron 설치 없이 Node.js에서 실행됩니다. 로컬 TCP 전송과 모의 연결 정보 서비스 및 데이터 채널을 사용해 파일 복사, 만료, 취소, 직접 연결 실패 시 전송 차단 등을 검증합니다.

`node test/rtc-smoke.js`를 실행하고 30초 안에 출력된 로컬 주소를 Chromium 브라우저에서 열면 두 WebRTC 피어 간에 합성 데이터와 수신 확인을 주고받습니다. 이 테스트는 외부 서비스를 사용하지 않으며 같은 컴퓨터의 주소로 mDNS 이름을 대체합니다. 서로 다른 공유기에서의 연결 여부는 양쪽 앱으로 별도 확인해야 합니다.
