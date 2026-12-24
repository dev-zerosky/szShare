'use strict'

const i18n = (() => {
  // Each row follows the same order as the Store manifest and language menu.
  const locales = ['ko-KR', 'en-US', 'ja-JP', 'zh-CN']
  const messages = {
    language: ['언어', 'Language', '言語', '语言'],
    version: ['현재 버전', 'Current version', '現在のバージョン', '当前版本'],
    minimize: ['최소화', 'Minimize', '最小化', '最小化'],
    maximize: ['최대화', 'Maximize', '最大化', '最大化'],
    restore: ['이전 크기로 복원', 'Restore', '元のサイズに戻す', '还原'],
    close: ['닫기', 'Close', '閉じる', '关闭'],
    help: ['도움말', 'Help', 'ヘルプ', '帮助'],
    shortcuts: ['키보드 단축키', 'Keyboard shortcuts', 'キーボードショートカット', '键盘快捷键'],
    pasteShortcut: ['첫 화면에서 코드나 링크 붙여넣기', 'Paste a code or link on the home screen', 'ホームでコードかリンクを貼り付け', '在首页粘贴接收码或链接'],
    backShortcut: ['팝업 닫기 또는 뒤로 가기', 'Close a dialog or go back', 'ダイアログを閉じる・戻る', '关闭弹窗或返回'],
    rename: ['기기 표시 이름 변경', 'Change device name', '端末の表示名を変更', '更改设备显示名称'],
    deviceName: ['기기 표시 이름', 'Device display name', '端末の表示名', '设备显示名称'],
    nameHint: ['주변 기기에 표시할 이름을 32자 이내로 입력하세요. 비워 두고 저장하면 컴퓨터 이름을 사용해요.', 'Choose a name for nearby devices, up to 32 characters. Save an empty name to use your computer name.', '周辺の端末に表示する名前を32文字以内で入力します。空欄で保存するとコンピューター名を使います。', '输入向附近设备显示的名称，最多 32 个字符。留空并保存可恢复电脑名称。'],
    invalidName: ['다른 이름을 입력해 주세요.', 'Enter a different name.', '別の名前を入力してください。', '请输入其他名称。'],
    save: ['저장', 'Save', '保存', '保存'],
    fileList: ['파일 목록', 'File list', 'ファイル一覧', '文件列表'],
    fileCount: ['파일 {n}개', 'Files · {n}', 'ファイル {n} 件', '{n} 个文件'],
    folder: ['폴더', 'Folder', 'フォルダー', '文件夹'],
    previous: ['이전', 'Previous', '前へ', '上一页'],
    next: ['다음', 'Next', '次へ', '下一页'],
    checkingSpace: ['저장 공간을 확인하고 있어요.', 'Checking free space…', '空き容量を確認中…', '正在检查可用空间…'],
    back: ['뒤로', 'Back', '戻る', '返回'],
    helpSend: [
      '‘파일 보내기’를 누르고 파일이나 폴더를 끌어다 놓으세요. 주변 기기를 선택하거나 받기 코드를 복사해 상대방에게 보내세요. 전송이 끝날 때까지 양쪽 모두 앱을 열어 두세요.',
      'Choose “Send files” and drop files or folders into the window. Select a nearby device or copy the code and share it with the recipient. Keep both apps open until the transfer finishes.',
      '「ファイルを送る」を選び、ファイルやフォルダーをドラッグ＆ドロップします。近くの端末を選ぶか、受け取りコードをコピーして相手に伝えます。転送が終わるまで両方の端末でアプリを開いておいてください。',
      '点击“发送文件”，拖入文件或文件夹。选择附近的设备，或复制接收码发给对方。传输完成前，请在两台设备上保持应用打开。'
    ],
    helpReceive: [
      '오른쪽 아래에서 저장 위치를 확인하세요. ‘파일 받기’에 신뢰하는 사람이 보낸 코드를 붙여넣으면 바로 저장됩니다. 주변 기기에서 요청이 오면 보낸 기기와 파일 정보를 확인하고 ‘수락하고 받기’를 누르세요.',
      'Check the save location at the bottom right. In “Receive files”, paste a code from someone you trust to start saving immediately. For a nearby request, review the device and file details, then select “Accept and save”.',
      '右下で保存先を確認します。「ファイルを受け取る」に信頼できる相手のコードを貼り付けると、すぐに保存が始まります。近くの端末からのリクエストは送信元とファイルを確認し、「許可して保存」を選びます。',
      '在右下角确认保存位置。在“接收文件”中粘贴可信任的人发来的接收码后，文件会立即开始保存。收到附近设备的请求时，请核对设备和文件信息，再点击“接受并保存”。'
    ],
    helpNearby: [
      '두 기기를 같은 네트워크에 연결하고 양쪽에서 ‘주변 기기’를 켜세요. 이름이 같으면 받는 쪽 화면 왼쪽 아래의 기기 이름에 마우스를 올려 6자리 번호를 대조하세요. 요청은 30초 뒤에 만료됩니다.',
      'Connect both devices to the same network and turn on “Nearby devices” on both. If names match, hover over the device name at the bottom left on the receiving device to compare the six-digit ID. Requests expire after 30 seconds.',
      '両方の端末を同じネットワークに接続し、「近くの端末」をオンにします。同名の端末がある場合は、受信側の画面左下の端末名にマウスを合わせて6桁の番号を照合します。リクエストは30秒で失効します。',
      '将两台设备连接到同一网络，并在两端开启“附近设备”。如有同名设备，请将鼠标悬停在接收方屏幕左下角的设备名称上，核对六位识别码。请求将在 30 秒后失效。'
    ],
    helpConnection: ['연결이 안 될 때', 'Connection problems', '接続できないとき', '无法连接时'],
    helpTrouble: [
      '기기가 목록에 없으면 받기 코드를 사용하세요. 코드는 10분 안에 한 번만 쓸 수 있습니다. 전송이 끊겼다면 새 코드를 만드세요. 게스트 Wi-Fi나 방화벽이 직접 연결을 차단하면 다른 네트워크에서 시도하세요.',
      'If a device is missing, try a transfer code. Codes work once and expire after 10 minutes. Create a new code if a transfer stops. If guest Wi-Fi or a firewall blocks direct connections, try a different network.',
      '端末が表示されない場合は受け取りコードをお試しください。コードは10分以内に一度だけ使えます。転送が中断したら新しいコードを発行してください。ゲストWi-Fiやファイアウォールで直接接続できない場合は、別のネットワークをお試しください。',
      '如果找不到设备，请使用接收码。接收码在 10 分钟内有效，仅可使用一次。传输中断后，请重新生成接收码。如果访客 Wi-Fi 或防火墙阻止直连，请尝试其他网络。'
    ],
    helpSafety: ['개인정보와 파일 보호', 'Privacy and file security', 'プライバシーとファイルの保護', '隐私与文件安全'],
    helpPrivacy: [
      '파일은 암호화해 두 기기 사이에서 직접 전송합니다. 코드를 아는 사람은 누구나 받을 수 있으니 받을 사람에게만 공유하세요. 공용 네트워크에서 기기 이름을 숨기려면 ‘주변 기기’를 끄세요.',
      'Files are encrypted and sent directly between the two devices. Anyone with the code can receive them, so share it only with the intended recipient. Turn off “Nearby devices” to hide your device name on public networks.',
      'ファイルは暗号化され、端末間で直接転送されます。コードを知っている人は誰でも受け取れるため、送信先の相手だけに伝えてください。公共のネットワークで端末名を隠すには「近くの端末」をオフにします。',
      '文件经过加密后在两台设备间直接传输。任何知道接收码的人都可以接收文件，请仅将接收码分享给指定的接收人。在公共网络中可关闭“附近设备”来隐藏设备名称。'
    ],
    viewLicenses: ['오픈 소스 라이선스 보기', 'View open source licenses', 'オープンソースライセンスを表示', '查看开源许可证'],
    licenses: ['오픈 소스 라이선스', 'Open source licenses', 'オープンソースライセンス', '开源许可证'],
    findLicense: ['구성 요소 검색', 'Search components', 'コンポーネントを検索', '搜索组件'],
    components: ['구성 요소', 'Components', 'コンポーネント', '组件'],
    noComponent: ['검색 결과가 없습니다.', 'No results found.', '検索結果がありません。', '未找到匹配的组件。'],
    loadingLicenses: ['라이선스를 불러오는 중…', 'Loading licenses…', 'ライセンスを読み込み中…', '正在加载许可证…'],
    licenseFailed: ['라이선스를 불러오지 못했습니다.', 'Could not load licenses.', 'ライセンスを読み込めませんでした。', '无法加载许可证。'],
    nearby: ['주변 기기', 'Nearby devices', '近くの端末', '附近设备'],
    pausedNearby: ['요청 링크를 종료하면 주변 기기 설정을 변경할 수 있어요.', 'End the request link to change discovery settings.', '依頼リンクを無効にすると検出設定を変更できます。', '停用请求链接后即可更改附近设备设置。'],
    requestLink: ['요청 링크 복사', 'Copy request link', '依頼リンクをコピー', '复制请求链接'],
    endLink: ['링크 종료', 'End link', 'リンクを無効化', '停用链接'],
    linkPreparing: ['링크 준비 중…', 'Preparing link…', 'リンクを準備中…', '正在准备链接…'],
    linkActive: ['링크 사용 중', 'Link active', 'リンク有効', '链接有效'],
    localLink: ['같은 네트워크 전용', 'Local link only', '同じネットワークのみ', '仅限局域网'],
    linkChanged: ['링크가 변경됐어요. 다시 복사해 공유하세요.', 'Link changed. Copy and share it again.', 'リンクが変わりました。再度コピーして共有してください。', '链接已更改，请重新复制并分享。'],
    linkIncoming: ['링크로 전송 요청이 왔어요', 'File request via link', 'リンク経由の受信リクエスト', '来自链接的传输请求'],
    declineIn: ['{n}초 후 자동 거절', 'Declines in {n}s', '{n}秒後に自動拒否', '{n} 秒后自动拒绝'],
    uploadPrompt: ['상대방이 요청한 파일 선택', 'Choose files to send to the requester', '依頼されたファイルを選択', '选择要发给请求方的文件'],
    requestUpload: ['전송 요청', 'Request transfer', '送信を依頼', '请求发送'],
    requestSent: ['전송을 요청했어요', 'Request sent', '送信をリクエストしました', '已发送请求'],
    waitingApproval: ['상대방의 수락을 기다리고 있어요.', 'Waiting for approval', '相手の承認を待っています', '正在等待对方接受'],
    requestExpired: ['요청 시간이 지났어요. 다시 요청해 주세요.', 'Request expired. Ask to try again.', '期限切れです。もう一度依頼してください。', '请求已过期，请重试。'],
    closeTransfer: ['앱을 닫으면 전송이 중단됩니다. 닫을까요?', 'Closing szShare stops the transfer. Close anyway?', '終了すると転送が中断されます。終了しますか？', '关闭应用将中断传输。确定要关闭吗？'],
    keepTransfer: ['계속 전송', 'Keep transferring', '転送を続ける', '继续传输'],
    stopTransfer: ['전송 중단 후 닫기', 'Stop and close', '中断して終了', '停止并关闭'],
    reselect: ['다시 선택', 'Choose again', '選び直す', '重新选择'],
    renewCode: ['새 코드 만들기', 'New code', 'コードを再発行', '生成新接收码'],
    measuring: ['속도 측정 중…', 'Measuring speed…', '速度を測定中…', '正在测速…'],
    checkingPeer: ['상대방 응답 대기 중…', 'Waiting for peer…', '応答待ち…', '正在等待对方响应…'],
    timeLeft: ['약 {time} 남음', 'About {time} left', '残り約 {time}', '约剩 {time}'],
    finishing: ['마무리 중…', 'Finishing…', '処理中…', '正在完成…'],
    phoneSend: ['QR 코드로 보내기', 'Send via QR code', 'QRコードで送る', '通过二维码发送'],
    phoneReceive: ['QR 코드로 받기', 'Receive via QR code', 'QRコードで受け取る', '通过二维码接收'],
    phoneHelp: ['QR 코드와 링크로 전송', 'Transfer by QR code or link', 'QRコードやリンクで転送', '通过二维码或链接传输'],
    copyLink: ['링크 복사', 'Copy link', 'リンクをコピー', '复制链接'],
    copyFailed: ['복사 실패', 'Copy failed', 'コピー失敗', '复制失败'],
    phonePreparing: ['QR 코드를 준비하고 있습니다…', 'Preparing QR code…', 'QRコードを準備中…', '正在准备二维码…'],
    phoneOnline: ['QR 코드를 스캔하거나 브라우저에서 링크를 여세요.\n이 창을 닫아도 링크는 유지돼요.', 'Scan the QR code or open the link in a browser.\nClosing this dialog keeps the link active.', 'QRコードを読み取るか、ブラウザーでリンクを開きます。\nこの画面を閉じてもリンクは有効です。', '请扫描二维码或用浏览器打开链接。\n关闭此窗口后链接仍然有效。'],
    phoneScan: ['같은 네트워크에서만 QR 코드와 링크를 사용할 수 있어요.\n이 창을 닫아도 링크는 유지돼요.', 'The QR code and link only work on the same network.\nClosing this dialog keeps the link active.', 'QRコードとリンクは同じネットワークでのみ使えます。\nこの画面を閉じてもリンクは有効です。', '二维码和链接仅限同一网络内使用。\n关闭此窗口后链接仍然有效。'],
    phoneTrust: ['전송 상대방에게만 QR 코드와 링크를 공유하세요.', 'Share the QR code and link only with your transfer partner.', 'QRコードとリンクは転送相手にだけ共有してください。', '请仅与传输对象分享二维码和链接。'],
    phoneNetwork: ['링크를 준비하지 못했어요. 네트워크 연결을 확인하고 다시 시도하세요.', 'Cannot create link. Check your connection and try again.', 'リンクを作成できません。接続を確認して再試行してください。', '无法生成链接，请检查网络后重试。'],
    phoneSent: ['브라우저로 받았다면 ‘파일 저장’을 눌러 주세요.', 'In a browser, select “Save file” to finish.', 'ブラウザーで受け取った場合は「ファイルを保存」を押してください。', '使用浏览器接收时，请点击“保存文件”。'],
    helpPhone: [
      '보내려면 파일을 선택한 뒤 ‘링크 복사’를, 받으려면 ‘파일 받기’에서 ‘요청 링크 복사’를 누르세요. 상대방은 브라우저에서 열거나 앱의 ‘파일 받기’에 붙여넣을 수 있어요. 요청 링크로 보낼 때는 직접 파일을 선택하고 상대방이 30초 안에 수락해야 해요. QR 창을 닫아도 링크는 유지됩니다. 공유를 중지하려면 ‘링크 종료’를 누르세요.',
      'Select files and copy a link, or choose “Copy request link” under “Receive files”. Open links in a browser or paste them in “Receive files”. Request links require you to choose the files and the recipient to accept within 30 seconds. Closing the QR dialog keeps the link active. Select “End link” to stop sharing.',
      'ファイルを選んでリンクをコピーするか、受信画面で依頼リンクをコピーします。ブラウザーで開くか、受信画面に貼り付けます。依頼リンクではファイルを選び、相手が30秒以内に承認すると転送が始まります。QR画面を閉じてもリンクは有効です。共有を止めるには「リンクを無効化」を押してください。',
      '选择文件后复制链接，或在接收页面复制请求链接。在浏览器中打开或粘贴到接收页面。使用请求链接时，需手动选择文件，对方须在30秒内接受。关闭二维码窗口后链接仍然有效。点击“停用链接”可停止分享。'
    ],
    showDevice: ['주변 검색 켜기 · 같은 네트워크에 기기 이름을 표시합니다.', 'Enable discovery and show your device name on this network', '検出を有効にして同じネットワークに端末名を表示', '开启发现并在同一网络中显示设备名称'],
    hideDevice: ['주변 검색 및 내 기기 표시 끄기', 'Stop discovery and hide this device', '検出を停止してこの端末を非表示にする', '停止搜索并隐藏本机'],
    noLan: ['주변 검색을 사용할 수 없어요. 받기 코드를 이용해 주세요.', 'Discovery unavailable. Share the code instead.', '近くの端末を検出できません。コードをお使いください。', '无法发现附近设备，请使用接收码。'],
    looking: ['같은 네트워크에서 szShare가 열린 기기를 찾고 있어요.', 'Looking for devices running szShare on this network…', '同じネットワークでszShareを開いている端末を探しています。', '正在搜索同一网络中运行 szShare 的设备。'],
    selectDevice: ['파일을 받을 기기를 선택하세요.', 'Select a device to send files to.', '送信先の端末を選んでください。', '请选择接收文件的设备。'],
    matchDevice: ['이름이 같다면 상대방 화면 왼쪽 아래의 기기 이름에 마우스를 올려 번호를 확인하세요.', 'Same name? Ask the recipient to hover over their device name at the bottom left.', '同名の場合は、相手の画面左下の端末名にマウスを合わせて番号を確認してください。', '如有同名设备，请让对方将鼠标悬停在左下角的设备名称上核对编号。'],
    inviting: ['{device} 기기에서 수락을 기다리고 있어요.', 'Waiting for {device} to accept…', '{device} の承認を待っています。', '正在等待 {device} 接受请求。'],
    withdraw: ['요청 취소', 'Withdraw request', 'リクエストを取り消す', '撤回请求'],
    declined: ['상대방이 요청을 거절했어요.', 'The recipient declined your request.', '相手がリクエストを拒否しました。', '对方已拒绝请求。'],
    inviteFailed: ['응답이 없어요. 다시 시도하거나 코드를 공유해 주세요.', 'No response. Try again or share the code.', '応答がありません。再試行するかコードを共有してください。', '设备无响应，请重试或分享接收码。'],
    incoming: ['주변 기기에서 전송을 요청했어요', 'Incoming transfer', '近くの端末からの転送リクエスト', '附近设备请求发送文件'],
    offerHint: ['보내는 사람을 확인한 후 수락하세요. 아래 폴더에 저장됩니다.', 'Only accept files from a sender you trust. Files will be saved here.', '送信元を確認してから許可してください。以下のフォルダーに保存します。', '请确认发送方可信后再接受。文件将保存到以下文件夹。'],
    decline: ['거절', 'Decline', '拒否', '拒绝'],
    accept: ['수락하고 받기', 'Accept and save', '許可して保存', '接受并保存'],
    home: ['처음으로', 'Home', 'ホームへ', '返回首页'],
    supportLink: ['개발자 후원', 'Support the developer', '開発者を応援', '支持开发者'],
    supportTitle: ['szShare 개발을 응원해 주세요', 'Support szShare', 'szShareの開発を応援する', '支持 szShare 的开发'],
    supportText: ['후원은 선택 사항이에요. 후원하지 않아도 모든 기능을 무료로 사용할 수 있어요.', 'Support is optional. All features are free for everyone.', '支援は任意です。支援の有無にかかわらず、すべての機能を無料で使えます。', '赞助完全自愿。无论是否赞助，你都可以免费使用所有功能。'],
    supportAction: ['Ko-fi에서 후원하기', 'Support on Ko-fi', 'Ko-fiで応援する', '在 Ko-fi 上赞助'],
    supportNotice: ['기본 브라우저에서 Ko-fi 후원 페이지가 열려요.', 'The Ko-fi page opens in your default browser.', '既定のブラウザーでKo-fiの支援ページが開きます。', '将在默认浏览器中打开 Ko-fi 赞助页面。'],
    supportFailed: ['후원 페이지를 열 수 없습니다. 기본 브라우저 설정을 확인해 주세요.', 'Couldn’t open Ko-fi. Check your default browser settings.', 'Ko-fiを開けません。既定のブラウザーの設定を確認してください。', '无法打开 Ko-fi，请检查默认浏览器设置。'],
    question: ['파일을 어떻게 공유할까요?', 'How would you like to share?', 'ファイルをどう共有しますか？', '你想如何分享文件？'],
    intro: ['다른 네트워크에서도 파일을 두 기기 사이에 직접 전송하세요.', 'Transfer files directly between devices, even on different networks.', '異なるネットワークの端末同士でも、ファイルを直接転送できます。', '即使两台设备不在同一网络，也能直接传输文件。'],
    send: ['파일 보내기', 'Send files', 'ファイルを送る', '发送文件'],
    sendHint: ['파일이나 폴더로 코드 만들기', 'Create a transfer code', 'ファイルやフォルダーを選択', '选择文件或文件夹生成接收码'],
    receive: ['파일 받기', 'Receive files', 'ファイルを受け取る', '接收文件'],
    receiveHint: ['코드나 링크 붙여넣기', 'Paste a code or link', 'コードかリンクを貼り付け', '粘贴接收码或链接'],
    drop: ['여기에 파일이나 폴더를 놓으세요', 'Drop files or folders here', 'ここにファイルやフォルダーをドロップ', '将文件或文件夹拖放到这里'],
    files: ['파일 선택', 'Choose files', 'ファイルを選択', '选择文件'],
    folders: ['폴더 선택', 'Choose folders', 'フォルダーを選択', '选择文件夹'],
    chooseFiles: ['보낼 파일 선택', 'Choose files to send', '送信するファイルを選択', '选择要发送的文件'],
    chooseFolders: ['보낼 폴더 선택', 'Choose folders to send', '送信するフォルダーを選択', '选择要发送的文件夹'],
    chooseDestination: ['받은 파일 저장 위치', 'Choose where to save received files', '受信ファイルの保存先を選択', '选择接收文件的保存位置'],
    trust: ['받을 파일은 바로 저장돼요. 신뢰하는 사람의 코드나 링크만 붙여넣으세요.', 'Downloads save automatically. Only use codes or links from people you trust.', '受信ファイルは自動で保存されます。信頼できる相手のコードやリンクだけを使ってください。', '收到的文件将自动保存。请仅粘贴可信来源的接收码或链接。'],
    code: ['받기 코드 또는 링크', 'Transfer code or link', '受け取りコードまたはリンク', '接收码或链接'],
    enterCode: ['받기 코드 또는 링크 입력', 'Enter a code or link', 'コードまたはリンクを入力', '输入接收码或链接'],
    paste: ['붙여넣기', 'Paste', '貼り付け', '粘贴'],
    change: ['변경', 'Change', '変更', '更改'],
    output: ['일회용 받기 코드', 'One-time transfer code', '使い捨ての受け取りコード', '一次性接收码'],
    copy: ['코드 복사', 'Copy code', 'コードをコピー', '复制接收码'],
    copied: ['복사 완료', 'Copied', 'コピーしました', '已复制'],
    expires: ['코드 만료까지', 'Code expires in', 'コードの有効期限まで', '接收码剩余有效时间'],
    cancel: ['전송 취소', 'Cancel transfer', '転送をキャンセル', '取消传输'],
    retry: ['다시 시도', 'Try again', '再試行', '重试'],
    open: ['저장 폴더 열기', 'Open folder', '保存先を開く', '打开保存文件夹'],
    saveTo: ['저장 위치', 'Save to', '保存先', '保存位置'],
    changeLocation: ['저장 위치 변경', 'Change save location', '保存先を変更', '更改保存位置'],
    preparing: ['파일 확인 중', 'Checking files', 'ファイルを確認中', '正在检查文件'],
    preparingHint: ['보낼 항목을 확인하고 있어요.', 'Checking the items you selected.', '送信する項目を確認しています。', '正在检查要发送的项目。'],
    connecting: ['연결 중', 'Connecting', '接続中', '正在连接'],
    connectingHint: ['보내는 기기에 연결하고 있어요.', 'Connecting to the sender’s device.', '送信側の端末に接続しています。', '正在连接发送方的设备。'],
    linking: ['직접 연결 중', 'Connecting directly', '直接接続中', '正在建立直连'],
    linkingHint: ['두 기기를 연결하고 있어요. 파일은 중계 서버를 거치지 않아요.', 'Connecting the devices. Files travel directly without a relay server.', '端末同士を接続しています。ファイルは中継サーバーを経由しません。', '正在连接两台设备。文件不会经过中转服务器。'],
    ready: ['받기 코드가 준비됐어요', 'Your code is ready', '受け取りコードを発行しました', '接收码已生成'],
    preparingCode: ['받기 코드 준비 중', 'Preparing your code', '受け取りコードを準備中', '正在准备接收码'],
    retryService: ['연결 서버에 다시 접속하고 있어요.', 'Reconnecting to the server.', 'サーバーに再接続しています。', '正在重新连接服务器。'],
    localRetry: ['같은 네트워크에서는 바로 받을 수 있어요. 서버에 다시 연결 중이에요.', 'Ready on the same network. Reconnecting to the server.', '同じネットワークでは受信できます。サーバーに再接続中です。', '同一网络内可立即接收。正在重新连接服务器。'],
    localOnly: ['연결 서버에 접속하지 못했어요. 지금은 같은 네트워크에서만 받을 수 있어요.', 'Couldn’t reach the server. Transfers are limited to the same network.', 'サーバーに接続できませんでした。現在は同じネットワークでのみ受信できます。', '无法连接服务器。目前仅限同一网络内接收。'],
    codeUpgraded: ['다른 네트워크에서도 받을 수 있어요. 새 코드를 복사해 공유하세요.', 'Ready across networks. Copy and share the new code.', '別のネットワークでも受信できます。新しいコードをコピーして共有してください。', '现在可跨网络接收。请复制并分享新接收码。'],
    share: ['코드나 링크를 공유하고 전송이 끝날 때까지 앱을 열어 두세요.', 'Share a code or link and keep this window open until the transfer finishes.', '相手にコードかリンクを伝え、転送が終わるまでこのウィンドウを開いたままにしてください。', '请将接收码或链接发给对方，并保持此窗口打开，直到传输完成。'],
    shareNearby: ['기기를 선택하거나 코드나 링크를 공유하세요. 전송이 끝날 때까지 앱을 열어 두세요.', 'Choose a device or share a code or link. Keep this window open until the transfer finishes.', '端末を選ぶかコードやリンクを共有し、転送が終わるまでこの画面を開いてください。', '请选择设备或分享接收码或链接，并保持窗口打开直到传输结束。'],
    sending: ['파일 보내는 중', 'Sending files', 'ファイルを送信中', '正在发送文件'],
    sendingHint: ['상대방이 파일을 받고 있어요.', 'The recipient is downloading your files.', '相手がファイルを受信しています。', '对方正在接收文件。'],
    receiving: ['파일 받는 중', 'Receiving files', 'ファイルを受信中', '正在接收文件'],
    receivingHint: ['선택한 위치에 파일을 저장하고 있어요.', 'Saving files to your chosen folder.', '選択したフォルダーにファイルを保存しています。', '正在将文件保存到所选文件夹。'],
    sent: ['파일을 보냈어요', 'Files sent', '送信が完了しました', '文件已发送'],
    sentHint: ['상대방이 모든 파일을 저장했어요.', 'The recipient has saved all the files.', 'すべてのファイルが相手の端末に保存されました。', '对方已保存所有文件。'],
    received: ['파일을 받았어요', 'Files received', '受信が完了しました', '文件已接收'],
    receivedHint: ['저장 폴더에서 받은 파일을 확인하세요.', 'Open the folder to view your files.', '保存先のフォルダーでファイルを確認してください。', '打开保存文件夹即可查看收到的文件。'],
    more: ['외 {n}개', 'and {n} more', 'ほか{n}件', '及另外 {n} 项'],
    failed: ['전송할 수 없어요', 'Transfer failed', '転送できませんでした', '传输失败'],
    retryHint: ['전송하지 못했습니다. 새 코드로 다시 시도해 주세요.', 'Try the transfer again with a new code.', '新しいコードでもう一度転送してください。', '请使用新的接收码重试。'],
    actionFailed: ['작업을 완료하지 못했습니다. 다시 시도해 주세요.', 'Couldn’t complete the action. Please try again.', '操作を完了できませんでした。もう一度お試しください。', '无法完成操作，请重试。'],
    invalid: ['올바른 받기 코드나 링크를 붙여넣어 주세요.', 'Paste a valid code or link.', '正しいコードかリンクを貼り付けてください。', '请粘贴有效的接收码或链接。'],
    openFailed: ['저장 폴더를 열 수 없습니다.', 'Couldn’t open the destination folder.', '保存先のフォルダーを開けません。', '无法打开保存文件夹。'],
    dropFailed: ['컴퓨터에 저장된 파일이나 폴더를 놓아 주세요.', 'Drop files or folders stored on your computer.', 'この端末に保存されているファイルやフォルダーをドロップしてください。', '请拖放保存在电脑上的文件或文件夹。']
  }

  const errors = {
    localCodeOnly: ['같은 네트워크 전용 코드예요. 같은 네트워크에 연결하거나 새 코드를 요청하세요.', 'Local code only. Join the same network or ask for a new code.', 'ローカル専用コードです。同じネットワークに接続するか、新しいコードを依頼してください。', '此接收码仅限局域网。请连接同一网络或索取新接收码。'],
    networkChanged: ['네트워크가 바뀌었어요. 코드나 링크를 새로 만들어 주세요.', 'Network changed. Create a new code or link.', 'ネットワークが変わりました。コードかリンクを再発行してください。', '网络已更改，请重新生成接收码或链接。'],
    selectionChanged: ['선택한 파일이나 폴더가 변경됐어요. 다시 선택해 주세요.', 'Files or folders changed. Select them again.', 'ファイルやフォルダーが変わりました。選び直してください。', '文件或文件夹已更改，请重新选择。'],
    invalidLink: ['올바른 szShare 링크를 끝까지 붙여넣어 주세요.', 'Paste a complete szShare link.', 'szShareのリンクを最後まで貼り付けてください。', '请粘贴完整的 szShare 链接。'],
    localLinkOnly: ['같은 네트워크에 연결한 뒤 링크를 다시 붙여넣으세요.', 'Join the same network and paste the link again.', '同じネットワークに接続してリンクを貼り直してください。', '请连接到同一网络并重新粘贴链接。'],
    ownLink: ['이 기기에서 만든 링크예요. 다른 기기에서 열어 주세요.', 'Open this link on another device.', 'このリンクは別の端末で開いてください。', '请在其他设备上打开此链接。'],
    linkUnavailable: ['링크에 연결할 수 없어요. 새 링크를 요청해 주세요.', 'Cannot connect. Ask for a new link.', '接続できません。新しいリンクを依頼してください。', '无法连接，请索取新链接。'],
    linkLimit: ['링크 전송 한도를 넘었어요. PC용 받기 코드를 사용하세요.', 'Link limit exceeded. Use a PC transfer code.', 'リンク転送の上限を超えました。PC用のコードを使ってください。', '已超出链接传输限制，请使用电脑接收码。'],
    notAccepted: ['상대방이 거절했거나 수락 시간이 지났어요.', 'Request declined or timed out.', '相手が拒否したか、承認期限が切れました。', '对方已拒绝或请求已超时。'],
    ENOSPC: ['저장 공간이 부족합니다. 다른 저장 위치를 선택해 주세요.', 'Not enough space. Choose another folder.', '空き容量が不足しています。別の保存先を選んでください。', '存储空间不足，请选择其他保存位置。'],
    EACCES: ['파일 또는 네트워크에 접근할 권한이 없습니다.', 'Permission to access the file or network was denied.', 'ファイルまたはネットワークへのアクセス権がありません。', '没有权限访问文件或网络。'],
    EPERM: ['파일 접근 권한을 확인해 주세요.', 'Check your file permissions.', 'ファイルのアクセス権を確認してください。', '请检查文件访问权限。'],
    ENOENT: ['파일이나 폴더를 찾을 수 없습니다.', 'File or folder not found.', 'ファイルまたはフォルダーが見つかりません。', '找不到文件或文件夹。'],
    EBUSY: ['다른 프로그램이 파일을 사용 중입니다.', 'Another app is using this file.', '別のアプリがファイルを使用しています。', '其他程序正在使用此文件。'],
    ECONNRESET: ['상대 기기와 연결이 끊어졌습니다.', 'The other device disconnected.', '相手の端末との接続が切れました。', '与对方设备的连接已断开。'],
    ECONNREFUSED: ['보내는 기기에 연결할 수 없습니다. 새 코드를 확인해 주세요.', 'Can’t connect to the sender. Ask for a new code.', '送信側に接続できません。新しいコードを確認してください。', '无法连接发送方的设备，请索取新的接收码。'],
    ETIMEDOUT: ['연결 시간이 초과되었습니다. 네트워크를 확인해 주세요.', 'Connection timed out. Check your network.', '接続がタイムアウトしました。ネットワークを確認してください。', '连接超时，请检查网络。'],
    ENETUNREACH: ['네트워크 연결을 확인해 주세요.', 'Check your network connection.', 'ネットワーク接続を確認してください。', '请检查网络连接。'],
    EHOSTUNREACH: ['보내는 기기에 연결할 수 없습니다.', 'Can’t connect to the sender’s device.', '送信側の端末に接続できません。', '无法连接发送方的设备。'],
    blocked: ['직접 연결에 실패했습니다. 공유기나 방화벽이 연결을 차단했을 수 있습니다.', 'Direct connection failed. A router or firewall may be blocking it.', '直接接続できません。ルーターやファイアウォールが接続を遮断している可能性があります。', '无法建立直连。路由器或防火墙可能阻止了连接。'],
    expired: ['코드가 만료되었습니다. 다시 보내 주세요.', 'The code expired. Start a new transfer.', 'コードの有効期限が切れました。もう一度送信してください。', '接收码已过期，请重新发送。'],
    offline: ['연결 정보 서비스에 접속할 수 없습니다. 인터넷 연결을 확인해 주세요.', 'Can’t reach the connection service. Check your internet connection.', '接続情報サービスにアクセスできません。インターネット接続を確認してください。', '无法访问连接信息服务，请检查互联网连接。'],
    badName: ['사용할 수 없는 파일 이름이 있습니다.', 'A file name is not supported.', '使用できないファイル名があります。', '存在不支持的文件名。'],
    badList: ['파일 목록이 비어 있거나 너무 큽니다.', 'The file list is empty or too large.', 'ファイル一覧が空か、大きすぎます。', '文件列表为空或过大。'],
    badFilePath: ['파일 경로가 잘못되었습니다.', 'Invalid file path.', 'ファイルのパスが無効です。', '文件路径无效。'],
    duplicate: ['이름이 중복되거나 폴더 구조가 잘못되었습니다.', 'Duplicate names or invalid folder structure.', '名前が重複しているか、フォルダー構成が無効です。', '名称重复或文件夹结构无效。'],
    badSize: ['잘못된 파일 크기입니다.', 'Invalid file size.', 'ファイルサイズが無効です。', '文件大小无效。'],
    tooMany: ['항목이 너무 많거나 경로가 너무 깁니다.', 'Too many items or a path is too long.', '項目が多すぎるか、パスが長すぎます。', '项目过多或路径过长。'],
    special: ['바로 가기 링크나 특수 파일은 전송할 수 없습니다.', 'Links and special files can’t be sent.', 'リンクや特殊ファイルは送信できません。', '无法发送链接或特殊文件。'],
    badPath: ['잘못된 경로입니다.', 'Invalid path.', 'パスが無効です。', '路径无效。'],
    split: ['파일 목록이 너무 큽니다. 나누어 보내 주세요.', 'Too many files. Send them in smaller groups.', 'ファイル一覧が大きすぎます。分けて送信してください。', '文件列表过大，请分批发送。'],
    changed: ['전송 중 원본 파일이 변경되었습니다.', 'The source file changed during transfer.', '転送中に元のファイルが変更されました。', '源文件在传输过程中被修改。'],
    badLink: ['직접 연결 정보를 확인할 수 없습니다.', 'Can’t verify the direct connection details.', '直接接続の情報を確認できません。', '无法验证直连信息。'],
    noSignal: ['연결 정보를 전달할 수 없습니다. 잠시 후 다시 시도해 주세요.', 'Can’t send connection details. Try again later.', '接続情報を送信できません。しばらくしてからお試しください。', '无法发送连接信息，请稍后重试。'],
    unavailable: ['연결 정보 서비스에 접속할 수 없습니다.', 'Can’t reach the connection service.', '接続情報サービスにアクセスできません。', '无法访问连接信息服务。'],
    stopped: ['연결 대기가 중단되었습니다. 새 코드로 다시 시도해 주세요.', 'Stopped waiting for a connection. Try again with a new code.', '接続待ちが中断されました。新しいコードでお試しください。', '等待连接已中断，请使用新的接收码重试。'],
    badCode: ['올바른 szShare 코드를 붙여넣어 주세요.', 'Paste a valid szShare code.', '正しいszShareコードを貼り付けてください。', '请粘贴有效的 szShare 接收码。'],
    interrupted: ['연결이 끊어졌습니다. 새 코드로 다시 시도해 주세요.', 'Connection lost. Try again with a new code.', '接続が切れました。新しいコードでお試しください。', '连接已断开，请使用新的接收码重试。'],
    timeout: ['연결 시간이 초과되었습니다.', 'Connection timed out.', '接続がタイムアウトしました。', '连接超时。'],
    tooLarge: ['파일 목록이 너무 큽니다.', 'The file list is too large.', 'ファイル一覧が大きすぎます。', '文件列表过大。']
  }

  // Transfer modules use Korean messages internally. Only send known keys to the UI.
  function errorKey(error) {
    if (Object.hasOwn(errors, error.code)) return error.code
    return Object.keys(errors).find(key => errors[key][0] === error.message) || 'retryHint'
  }

  Object.assign(messages, errors)

  function systemLocale(languages) {
    for (const language of languages) {
      const prefix = language.toLowerCase().split(/[-_]/)[0]
      const match = locales.find(locale => locale.startsWith(prefix + '-'))
      if (match) return match
    }
    return 'en-US'
  }

  function translate(locale, key) {
    return messages[key][locales.indexOf(locale)]
  }

  return {locales, messages, systemLocale, translate, errorKey}
})()

if (typeof module !== 'undefined') module.exports = i18n
