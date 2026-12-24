'use strict'

Object.assign(i18n.messages, {
  install: ['앱 설치', 'Install app', 'アプリをインストール', '安装应用'],
  installHelp: ['자주 사용한다면 브라우저 메뉴에서 앱 설치 또는 홈 화면에 추가를 선택하세요.', 'Use Install or Add to Home Screen in your browser menu for quick access.', 'ブラウザーのメニューからインストールまたはホーム画面に追加できます。', '可在浏览器菜单中选择安装或添加到主屏幕。'],
  direct: ['기기 간 직접 전송', 'Direct device transfer', '端末間で直接転送', '设备间直传'],
  ipNotice: [
    '기기가 직접 연결되면 파일을 받기 전에도 상대방이 내 IP 주소를 알 수 있어요. 신뢰하는 사람과만 파일을 주고받으세요.',
    'A direct connection can reveal your IP address to the other person even before you accept a file. Only share files with people you trust.',
    '端末同士が直接接続すると、受信を承認する前でも相手にIPアドレスが伝わることがあります。信頼できる相手とだけファイルをやり取りしてください。',
    '设备直接连接时，即使您尚未同意接收文件，对方也可能获知您的 IP 地址。请仅与您信任的人互传文件。'
  ],
  viewPrivacy: ['개인정보처리방침 보기', 'View privacy policy', 'プライバシーポリシーを表示', '查看隐私政策'],
  appCompatibility: [
    'PC 앱과 파일을 주고받으려면 szShare 1.0.8 이상이 필요합니다.\n이전 버전 사용자는 양쪽 모두 웹에서 이용해 주세요.',
    'Sharing files with the desktop app requires szShare 1.0.8 or later.\nIf you have an older version, use the web version on both devices.',
    'PCアプリとファイルを送受信するには、szShare 1.0.8 以降が必要です。\n旧バージョンをお使いの場合は、両方の端末でWeb版をご利用ください。',
    '与电脑应用互传文件需要使用 szShare 1.0.8 或更高版本。\n如果使用旧版本，请在两台设备上都使用网页版。'
  ],
  makeRequest: ['파일 요청 링크 만들기', 'Create request link', '依頼リンクを作成', '创建请求链接'],
  requestReady: ['파일을 요청할 준비가 됐어요', 'Your request link is ready', '依頼リンクを作成しました', '请求链接已生成'],
  pasteHelp: ['신뢰하는 상대방의 받기 코드나 링크를 입력하세요.', 'Enter a code or link from someone you trust.', '信頼できる相手のコードかリンクを入力してください。', '请输入可信来源的接收码或链接。'],
  manualPaste: ['입력란에 직접 붙여넣어 주세요.', 'Paste into the field manually.', '入力欄に直接貼り付けてください。', '请手动粘贴到输入框。'],
  scan: ['QR 코드로 연결', 'Connect by QR code', 'QRコードで接続', '扫码连接'],
  stay: ['전송이 끝날 때까지 이 페이지를 열어 두세요.', 'Keep this page open until the transfer finishes.', '転送が終わるまでこのページを開いておいてください。', '传输完成前请保持此页面打开。'],
  approve: ['받을 파일을 확인하세요', 'Review incoming files', '受信するファイルを確認', '确认接收文件'],
  archiveHint: ['폴더와 여러 파일은 ZIP 파일 하나로 저장돼요.', 'Folders and multiple files are saved as a ZIP.', '複数のファイルとフォルダーはZIPにまとめて保存します。', '文件夹及多个文件将保存为 ZIP 文件。'],
  downloadFile: ['파일 저장', 'Save file', 'ファイルを保存', '保存文件'],
  saveHint: ['페이지를 닫기 전에 파일을 저장하세요.', 'Save the file before closing this page.', 'ページを閉じる前にファイルを保存してください。', '请在关闭页面前保存文件。'],
  downloaded: ['선택한 위치에 저장했어요.', 'Saved to the location you selected.', '選択した場所に保存しました。', '已保存到所选位置。'],
  delivered: ['상대방 기기로 전송을 마쳤어요.', 'Delivered to the other device.', '相手の端末に転送しました。', '已传输至对方设备。'],
  showMore: ['더 보기', 'Show more', 'さらに表示', '查看更多'],
  lanOnly: ['로컬 코드라면 PC 앱에서 받으세요. 로컬 링크는 같은 네트워크에서 주소창에 직접 여세요.', 'Use the desktop app for local codes. Open local links directly on the same network.', 'ローカルコードはPCアプリで、ローカルリンクは同じネットワークのブラウザーで開いてください。', '本地接收码请在电脑应用中使用。本地链接请在同一网络的浏览器地址栏中打开。'],
  webHelp: ['파일을 선택하고 코드나 링크를 상대방에게만 보내세요. 상대방은 앱이나 웹에서 받을 수 있어요. 파일을 요청하려면 받기 화면에서 요청 링크를 만드세요.', 'Select files and share the code or link only with the recipient. They can use the app or the web. To request files, create a link under Receive files.', 'ファイルを選んで相手にだけコードかリンクを伝えます。アプリでもブラウザーでも受信できます。受信画面では依頼リンクも作成できます。', '选择文件，仅向接收者分享接收码或链接。对方可在应用或网页接收。也可在接收页面创建请求链接。'],
  webLimits: ['전송 중에는 두 기기 모두 페이지를 열어 두세요. 직접 연결이 차단되면 전송할 수 없어요. 디스크에 바로 저장할 수 없는 브라우저에서는 최대 256 MiB까지 받을 수 있어요.', 'Keep both pages open. Transfers need a direct connection. Browsers without direct disk saving can receive up to 256 MiB.', '転送中は両方のページを開いたままにしてください。直接接続できない環境では転送できません。ディスクに直接保存できない環境の受信上限は256 MiBです。', '传输期间请保持双方页面打开。无法直连时无法传输。不支持直接写入磁盘的浏览器最多可接收 256 MiB。'],
  browserLimit: ['브라우저 수신 한도(256 MiB)를 넘었어요. PC 앱에서 받거나 파일을 나눠 보내세요.', 'Over the 256 MiB browser limit. Use the desktop app or send smaller groups.', '受信上限の256 MiBを超えました。PCアプリを使うか分割してください。', '超过 256 MiB 限制，请使用电脑应用或分批传输。'],
  largeFile: ['큰 파일은 메모리가 부족하면 전송이 중단될 수 있어요.', 'Large downloads can fail if the device runs low on memory.', '空きメモリが少ない場合、大きいファイルの受信に失敗することがあります。', '内存不足可能导致大文件接收失败。'],
  zipLimit: ['ZIP 한도를 넘었어요. 나눠 보내거나 PC 앱으로 받으세요.', 'ZIP limit exceeded. Split the selection or receive with the desktop app.', 'ZIPの上限超過です。分割するかPCアプリで受信してください。', '超过 ZIP 限制，请分批发送或使用电脑应用接收。'],
  unsupported: ['최신 브라우저에서 HTTPS로 접속해 주세요.', 'Open this page over HTTPS in a modern browser.', '最新のブラウザーでHTTPS接続してください。', '请使用最新版浏览器通过 HTTPS 访问。'],
  saveFailed: ['저장 권한과 남은 공간을 확인하세요.', 'Check write access and free space.', '書き込み権限と空き容量を確認してください。', '请检查写入权限和可用空间。']
})
