# WorkManager(閲覧履歴の定期確認)は内部の DB(Room)をリフレクションで作る。消すと起動時に落ちる(NoSuchMethodException: WorkDatabase_Impl.<init>)
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
