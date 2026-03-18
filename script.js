document.addEventListener('DOMContentLoaded', () => {
    const loadBtn = document.getElementById('load-btn');
    const apiKeyInput = document.getElementById('api-key');
    const progressContainer = document.getElementById('progress-container');
    const progressBar = document.getElementById('progress');
    const statusText = document.getElementById('status-text');

    let map = null;
    let geocoder = null;
    let markers = [];

    // localStorageからAPIキーを復元
    const savedApiKey = localStorage.getItem('gmaps_api_key');
    if (savedApiKey) {
        apiKeyInput.value = savedApiKey;
    }

    loadBtn.addEventListener('click', () => {
        const apiKey = apiKeyInput.value.trim();
        if (!apiKey) {
            alert("APIキーを入力してください。");
            return;
        }

        // APIキーを保存
        localStorage.setItem('gmaps_api_key', apiKey);
        
        loadBtn.disabled = true;
        loadBtn.innerText = "ロード中...";

        // 動的にGoogle Mapsスクリプトを読み込む
        if (typeof google === 'object' && typeof google.maps === 'object') {
            initApp();
        } else {
            const script = document.createElement('script');
            script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initMapInit`;
            script.async = true;
            script.defer = true;
            // スクリプトの読み込みエラーを検知
            script.onerror = () => {
                alert('Google Mapsの読み込みに失敗しました。APIキーが正しいか確認してください。');
                loadBtn.disabled = false;
                loadBtn.innerText = "データをマッピング";
            };
            window.initMapInit = initApp;
            document.head.appendChild(script);
        }
    });

    async function initApp() {
        if (!map) {
            // 店舗名や施設アイコン（POI）を非表示にし、地区名のみを残すスタイル
            const cleanMapStyles = [
                {
                    featureType: "poi",
                    stylers: [{ visibility: "off" }]
                },
                {
                    featureType: "transit",
                    stylers: [{ visibility: "off" }]
                }
            ];

            map = new google.maps.Map(document.getElementById('map'), {
                center: { lat: 34.3401, lng: 134.0434 }, // 香川県高松市付近
                zoom: 12,
                styles: cleanMapStyles,
                mapTypeControl: false,
                streetViewControl: false,
                fullscreenControl: false
            });
            geocoder = new google.maps.Geocoder();
        }

        // 既存のマーカーをクリア
        markers.forEach(marker => marker.setMap(null));
        markers = [];
        
        // --- 指定のランドマーク（高松市二番丁コミュニティセンター）を常に大きく表示 ---
        const communityCenterMarker = new google.maps.Marker({
            map: map,
            position: { lat: 34.3411037, lng: 134.041696 }, // 高松市二番丁コミュニティセンターの緯度経度
            icon: {
                path: "M12 17.27L18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z", // 星型アイコン
                fillColor: '#FFD700', // ゴールド
                fillOpacity: 1,
                strokeColor: '#000000',
                strokeWeight: 2,
                scale: 2.5, // 通常のピンより大きく
                anchor: new google.maps.Point(12, 12)
            },
            title: "高松市二番丁コミュニティセンター",
            zIndex: 999 // 他のピンより必ず上に表示
        });

        const ccInfoWindow = new google.maps.InfoWindow({
            content: `
                <div class="info-window">
                    <h3 style="color:#FFA000; font-size:1.2rem; border-bottom: 2px solid #FFA000; padding-bottom:5px;">⭐ 高松市二番丁コミュニティセンター</h3>
                    <p style="margin-top:8px;">香川県高松市錦町２丁目１−22</p>
                </div>
            `,
            ariaLabel: "高松市二番丁コミュニティセンター"
        });

        communityCenterMarker.addListener('click', () => {
            ccInfoWindow.open(map, communityCenterMarker);
        });
        
        // CSVからのマッピングをクリアする際にもコミュニティセンターは消えないように
        // makers配列には追加せず、単独で保持します。
        // -------------------------------------------------------------
        
        statusText.innerText = "CSVデータを読み込み中...";
        progressBar.style.width = '0%';
        
        try {
            // パスは同じディレクトリの student.csv
            const response = await fetch('student.csv');
            if(!response.ok) throw new Error('CSVファイルの読み込みに失敗しました');
            const data = await response.text();
            
            const students = parseCSV(data);
            if(students.length === 0) {
                alert('解析可能なデータが見つかりませんでした。');
                return;
            }
            processStudents(students);
        } catch (e) {
            statusText.innerText = `エラー: ${e.message}`;
            loadBtn.disabled = false;
            loadBtn.innerText = "データをマッピング";
        }
    }

    // CSVパース関数
    function parseCSV(text) {
        const lines = text.split(/\r?\n/);
        const result = [];
        
        // ヘッダーをスキップ（1行目）
        for (let i = 1; i < lines.length; i++) {
            let rowText = lines[i].trim();
            if (!rowText) continue;

            const cols = [];
            let inQuotes = false;
            let val = "";
            for (let j = 0; j < rowText.length; j++) {
                const char = rowText[j];
                if (char === '"') {
                    inQuotes = !inQuotes;
                } else if (char === ',' && !inQuotes) {
                    cols.push(val);
                    val = "";
                } else {
                    val += char;
                }
            }
            cols.push(val);

            // 郵便番号(0), 住所１(1), 住所２(2), 性別(3) または 性別が2番目のこともあるため柔軟に対応
            if (cols.length >= 4) {
                result.push({
                    zip: cols[0].trim(),
                    address1: cols[1].trim(),
                    address2: cols[2] ? cols[2].trim() : '',
                    gender: cols[3].trim()
                });
            } else if (cols.length === 3) {
                // Address2が省略されている場合
                result.push({
                    zip: cols[0].trim(),
                    address1: cols[1].trim(),
                    address2: '',
                    gender: cols[2].trim()
                });
            }
        }
        return result;
    }

    async function processStudents(students) {
        statusText.innerText = `ジオコーディング開始 (0 / ${students.length})`;
        let completed = 0;
        let successCount = 0;
        
        for (let i = 0; i < students.length; i++) {
            const student = students[i];
            
            // ジオコーディングしやすいように住所を正規化（部屋番号などは一旦外す）
            // 住所表記が長すぎると失敗しやすいので対応
            let searchAddress = student.address1.split(/[ 　]/)[0]; 

            try {
                await plotAddress(searchAddress, student);
                successCount++;
            } catch(e) {
                console.warn(`Failed to geocode: ${searchAddress}`, e);
            }

            completed++;
            progressBar.style.width = `${(completed / students.length) * 100}%`;
            statusText.innerText = `ピン配置中 (${completed} / ${students.length})`;

            // Google Maps OVER_QUERY_LIMIT対策のためのウェイト (約250ms〜300ms推奨)
            await new Promise(r => setTimeout(r, 250)); 
        }

        statusText.innerText = `完了！ (${successCount} 件成功)`;
        loadBtn.disabled = false;
        loadBtn.innerText = "データをマッピング";
    }

    function plotAddress(address, student) {
        return new Promise((resolve, reject) => {
            geocoder.geocode({ address: address }, (results, status) => {
                if (status === 'OK') {
                    const latlng = results[0].geometry.location;
                    const genderLabel = student.gender === '女' ? 'female' : 'male';
                    const pinColor = student.gender === '女' ? '#E91E63' : '#2196F3';

                    // SVGアイコンを使用してカスタムカラーのピンを作成
                    const marker = new google.maps.Marker({
                        map: map,
                        position: latlng,
                        icon: {
                            path: "M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5c-1.38 0-2.5-1.12-2.5-2.5s1.12-2.5 2.5-2.5 2.5 1.12 2.5 2.5-1.12 2.5-2.5 2.5z",
                            fillColor: pinColor,
                            fillOpacity: 1,
                            strokeColor: '#ffffff',
                            strokeWeight: 1.5,
                            scale: 1.8,
                            anchor: new google.maps.Point(12, 22)
                        },
                        title: `${student.address1} ${student.address2} (${student.gender})`,
                        animation: google.maps.Animation.DROP
                    });

                    // 情報ウィンドウ（ポップアップ）の中身
                    const infoContent = `
                        <div class="info-window">
                            <h3>住所情報</h3>
                            <p>${student.address1} ${student.address2}</p>
                            <span class="gender ${genderLabel}">${student.gender}</span>
                            <p style="margin-top:5px; font-size:0.75rem; color:#888;">〒${student.zip}</p>
                        </div>
                    `;

                    const infoWindow = new google.maps.InfoWindow({
                        content: infoContent,
                        ariaLabel: "Student Location Info"
                    });

                    marker.addListener('click', () => {
                        infoWindow.open(map, marker);
                    });

                    markers.push(marker);

                    resolve();
                } else if (status === 'OVER_QUERY_LIMIT') {
                    // 制限に引っかかった場合は少し長めに待機して再試行
                    setTimeout(() => {
                        plotAddress(address, student).then(resolve).catch(reject);
                    }, 1200);
                } else {
                    reject(status);
                }
            });
        });
    }
});
