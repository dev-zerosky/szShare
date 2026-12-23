'use strict'

const i18n = (() => {
  // Each row follows the same order as the Store manifest and language menu.
  const locales = ['ko-KR', 'en-US', 'ja-JP', 'zh-CN']
  const messages = {
    language: ['언어', 'Language', '言語', '语言'],
    version: ['현재 버전', 'Current version', '現在のバージョン', '当前版本'],
    nearby: ['주변 기기', 'Nearby devices', '近くの端末', '附近设备'],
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
    receiveHint: ['코드를 붙여넣어 바로 받기', 'Paste a code to receive', 'コードを貼り付けて受け取る', '粘贴接收码即可接收'],
    drop: ['여기에 파일이나 폴더를 놓으세요', 'Drop files or folders here', 'ここにファイルやフォルダーをドロップ', '将文件或文件夹拖放到这里'],
    files: ['파일 선택', 'Choose files', 'ファイルを選択', '选择文件'],
    folders: ['폴더 선택', 'Choose folders', 'フォルダーを選択', '选择文件夹'],
    chooseFiles: ['보낼 파일 선택', 'Choose files to send', '送信するファイルを選択', '选择要发送的文件'],
    chooseFolders: ['보낼 폴더 선택', 'Choose folders to send', '送信するフォルダーを選択', '选择要发送的文件夹'],
    chooseDestination: ['받은 파일 저장 위치', 'Choose where to save received files', '受信ファイルの保存先を選択', '选择接收文件的保存位置'],
    trust: ['신뢰하는 사람이 보낸 코드를 붙여넣으면 바로 저장돼요.', 'Files are saved automatically. Only paste a code from someone you trust.', '貼り付けると自動で保存されます。信頼できる相手のコードだけを使ってください。', '粘贴接收码后会自动保存文件。请只使用来自可信任的人的接收码。'],
    code: ['받기 코드', 'Transfer code', '受け取りコード', '接收码'],
    enterCode: ['받기 코드 입력', 'Enter transfer code', '受け取りコードを入力', '输入接收码'],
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
    localOnly: ['인터넷 연결을 사용할 수 없어 같은 네트워크에서만 받을 수 있어요.', 'No internet connection. Only devices on the same network can receive files.', 'インターネットに接続できないため、同じネットワーク内でのみ受け取れます。', '无法连接互联网。只有同一网络中的设备才能接收文件。'],
    share: ['상대방에게 코드를 공유하고 전송이 끝날 때까지 이 창을 열어 두세요.', 'Share this code with the recipient and keep this window open until the transfer finishes.', '相手にコードを伝え、転送が終わるまでこのウィンドウを開いたままにしてください。', '请将接收码发给对方，并保持此窗口打开，直到传输完成。'],
    shareNearby: ['기기를 선택하거나 코드를 공유하세요. 전송이 끝날 때까지 이 창을 열어 두세요.', 'Choose a device or share the code. Keep this window open until the transfer finishes.', '端末を選ぶかコードを共有し、転送が終わるまでこの画面を開いてください。', '请选择设备或分享接收码，并保持窗口打开直到传输结束。'],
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
    invalid: ['올바른 받기 코드를 붙여넣어 주세요.', 'Paste a valid transfer code.', '正しい受け取りコードを貼り付けてください。', '请粘贴有效的接收码。'],
    openFailed: ['저장 폴더를 열 수 없습니다.', 'Couldn’t open the destination folder.', '保存先のフォルダーを開けません。', '无法打开保存文件夹。'],
    dropFailed: ['컴퓨터에 저장된 파일이나 폴더를 놓아 주세요.', 'Drop files or folders stored on your computer.', 'この端末に保存されているファイルやフォルダーをドロップしてください。', '请拖放保存在电脑上的文件或文件夹。']
  }

  const errors = {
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
