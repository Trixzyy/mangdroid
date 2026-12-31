export interface IgnorableChannel {
	id: string;
	name: string;
	category: boolean;
	parentId: string | null;
}

/** The channels and categories a feature leaves out, as one reader may see and change them. */
export interface IgnoredChannels {
	/** The ignored channels the reader can see; a write sends the whole of this list. */
	channelIds: string[];
	/** Ignored channels the reader cannot see, which a write leaves as they are. */
	hidden: number;
	/** Every channel the reader could pick, each category followed by what is in it. */
	channels: IgnorableChannel[];
}
